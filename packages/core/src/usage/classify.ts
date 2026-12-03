import { basename, dirname } from "node:path";
import type { UsageEvent } from "./db.ts";

const asString = (v: unknown) => (typeof v === "string" ? v : undefined);

/**
 * Extra usage events implied by a finished tool call, on top of the plain `tool` row. Agents and
 * workflows are not here: pi-subagents announces every one of them on `pi.events`.
 */
export function classifyToolCall(
	toolName: string,
	args: unknown,
	outcome: { ok: boolean; durationMs?: number },
): UsageEvent[] {
	const a = (args ?? {}) as Record<string, unknown>;
	const out: UsageEvent[] = [];
	if (toolName === "read") {
		const path = asString(a.path);
		if (path && basename(path) === "SKILL.md")
			out.push({
				kind: "skill",
				name: basename(dirname(path)),
				ok: outcome.ok,
				detail: { trigger: "read" },
			});
	}
	return out;
}

/** `/skill:name` or a registered `/command` typed by the user. */
export function classifyInput(text: string, commands: ReadonlySet<string>): UsageEvent | undefined {
	const m = /^\/([^\s]+)/.exec(text);
	if (!m) return;
	const skill = /^skill:(.+)$/.exec(m[1]);
	if (skill) return { kind: "skill", name: skill[1], detail: { trigger: "slash" } };
	if (commands.has(m[1])) return { kind: "command", name: m[1] };
}

const lines = (result: unknown) => {
	const content = (result as { content?: { type?: string; text?: string }[] } | undefined)?.content;
	return (Array.isArray(content) ? content : [])
		.flatMap((c) => (c.type === "text" && c.text ? c.text.split("\n") : []))
		.map((l) => l.trim())
		.filter(Boolean);
};

/**
 * Why a tool call failed, for the `detail` of its usage row. A bash failure keeps only the exit code,
 * so command output (which can hold secrets) stays out of the log; other tools keep their first
 * message line, cut to 160 characters.
 */
export function failureDetail(toolName: string, result: unknown): Record<string, unknown> {
	const text = lines(result);
	if (toolName === "bash") {
		const code = /exited with code (\d+)/.exec(text.at(-1) ?? "")?.[1];
		return code ? { exit: Number(code) } : {};
	}
	return text.length ? { error: text[0].slice(0, 160) } : {};
}
