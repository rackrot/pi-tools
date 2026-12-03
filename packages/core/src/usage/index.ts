import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { readConfigLayers } from "../config.ts";
import { registerConfigSection } from "../config-ui.ts";
import { isObject } from "../json.ts";
import { classifyInput, classifyToolCall, failureDetail } from "./classify.ts";
import { getUsageDb, openUsage, record, type UsageCtx, writeCatalog } from "./db.ts";
import { report } from "./report.ts";

/** `usage.enabled` is on unless the highest layer that sets it says false. */
export function usageEnabled(layers: unknown[]): boolean {
	for (const l of [...layers].reverse())
		if (isObject(l) && typeof l.enabled === "boolean") return l.enabled;
	return true;
}

/** The slice of a pi-subagents `subagents:completed`/`failed` payload we read. */
interface AgentInfo {
	id: string;
	type: string;
	status: string;
	depth: number;
	durationMs: number;
	toolUses: number;
	parentAgentId?: string;
	workflowId?: string;
	tokens?: { total: number };
}

/** The slice of a pi-subagents `subagents:workflow_settled` payload we read. */
interface WorkflowSettled {
	id: string;
	name: string;
	status: string;
	durationMs: number;
	agentCount: number;
	failedCount: number;
}

/**
 * Local usage log (`<agentDir>/rackrot/usage.sqlite`): which tools, skills, agents, workflows and
 * commands get used, with a catalog of what was available so under-use shows up. Stores names,
 * counts and timings, never prompts, arguments or results. `/usage [days]` prints a report.
 *
 * Agents and workflows come from pi-subagents' `subagents:*` events, which cover every spawn (the
 * `Agent` tool, workflows, schedules, RPC). Each event is attributed to the session it fires in; the
 * subagents' own sessions run in this process and record their tool calls under their own session id.
 */
export default function usage(pi: ExtensionAPI): void {
	registerConfigSection({
		id: "usage",
		label: "Usage log",
		example: { usage: { enabled: true } },
		fields: [
			{
				path: ["usage", "enabled"],
				label: "usage log",
				description:
					"Record tool, skill, agent and command usage in a local sqlite file (default true).",
				kind: "boolean",
			},
		],
	});

	const calls = new Map<string, unknown>();
	/** This extension instance's own session; the event bus below is per instance. */
	let own: UsageCtx | undefined;

	pi.on("session_start", (_e, ctx) => {
		own = ctx;
		const db = openUsage({ enabled: usageEnabled(readConfigLayers("usage", ctx.cwd)) });
		if (!db) return;
		try {
			db.startSession({
				id: ctx.sessionManager.getSessionId(),
				projectRoot: ctx.cwd,
				model: ctx.model?.id,
				file: ctx.sessionManager.getSessionFile(),
			});
			db.touchCatalog([
				...pi.getAllTools().map((t) => ({
					kind: "tool" as const,
					name: t.name,
					source: t.sourceInfo?.source === "builtin" ? "builtin" : t.sourceInfo?.path,
				})),
				...pi.getCommands().map((c) => ({
					kind: (c.source === "skill" ? "skill" : "command") as "skill" | "command",
					name: c.name.replace(/^skill:/, ""),
				})),
			]);
			writeCatalog(db, ctx.cwd);
		} catch {}
	});

	pi.on("tool_execution_start", (e) => {
		calls.set(e.toolCallId, e.args);
	});

	pi.on("tool_execution_end", (e, ctx) => {
		const args = calls.get(e.toolCallId);
		calls.delete(e.toolCallId);
		// A model can call a tool that does not exist; that is not tool usage.
		if (!pi.getAllTools().some((t) => t.name === e.toolName)) return;
		const outcome = { ok: !e.isError, durationMs: e.durationMs };
		const detail = {
			...(e.parentToolCallId && { nested: true }),
			...(e.isError && failureDetail(e.toolName, e.result)),
		};
		record(
			{
				kind: "tool",
				name: e.toolName,
				...outcome,
				detail: Object.keys(detail).length ? detail : undefined,
			},
			ctx,
		);
		for (const ev of classifyToolCall(e.toolName, args, outcome)) record(ev, ctx);
	});

	pi.on("input", (e, ctx) => {
		const ev = classifyInput(e.text, new Set(pi.getCommands().map((c) => c.name)));
		if (ev) record(ev, ctx);
		return { action: "continue" };
	});

	const agentDone = (a: AgentInfo) =>
		record(
			{
				kind: "agent",
				name: a.type,
				ok: a.status === "completed" || a.status === "steered",
				durationMs: a.durationMs,
				detail: {
					depth: a.depth,
					toolUses: a.toolUses,
					tokens: a.tokens?.total,
					workflowId: a.workflowId,
					parentAgentId: a.parentAgentId,
				},
			},
			own,
		);
	pi.events.on("subagents:completed", (a) => agentDone(a as AgentInfo));
	pi.events.on("subagents:failed", (a) => agentDone(a as AgentInfo));
	pi.events.on("subagents:workflow_settled", (w) => {
		const x = w as WorkflowSettled;
		record(
			{
				kind: "workflow",
				name: x.name,
				ok: x.status === "completed",
				durationMs: x.durationMs,
				detail: { agents: x.agentCount, failed: x.failedCount },
			},
			own,
		);
	});

	pi.registerCommand("usage", {
		description: "Show tool, skill, agent and command usage (optional: number of days, default 30)",
		handler: async (args, ctx) => {
			const days = Number.parseInt(args.trim(), 10) || 30;
			const db = getUsageDb();
			ctx.ui.notify(db ? report(db.db, days) : "usage log is disabled", "info");
		},
	});
}
