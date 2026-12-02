import { mkdirSync } from "node:fs";
import { basename, isAbsolute, join, resolve } from "node:path";
import type { ExtensionCommandContext, ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	type ExtensionAPI,
	getAgentDir,
	isToolCallEventType,
} from "@earendil-works/pi-coding-agent";
import { configPath } from "@rackrot/pi-core/config";
import { registerConfigSection } from "@rackrot/pi-core/config-ui";
import { isRepoRoot } from "@rackrot/pi-core/git";
import { callModel, type ModelRef } from "@rackrot/pi-core/model-call";
import { missingModels } from "@rackrot/pi-core/retrieval";
import { captureNotes } from "./capture.ts";
import { registerMemoryCommand } from "./commands.ts";
import { loadConfig } from "./config.ts";
import { consolidateDue, spawnConsolidate } from "./consolidate.ts";
import { digestSession } from "./digest.ts";
import { injectionFor, resetInjection } from "./inject.ts";
import { migrateLayout } from "./migrate.ts";
import { type Summarize, summarizeProject } from "./summary.ts";
import { createMemory, kickEmbeddings, type Memory, registerTools } from "./tools.ts";
import { type ConfiguredConfig, guardReason, inspectRoot, nextSteps, setupVault } from "./vault.ts";

/** Longest the summary worker, final git sync and embeddings may hold up quitting pi. */
const SHUTDOWN_MS = 30_000;

/**
 * Long-term memory in a git-managed Obsidian vault. Without `memory.root` in the global config
 * only `/memory-init` and the config section exist and nothing else happens.
 */
export default function (pi: ExtensionAPI) {
	const configured = (cwd: string): ConfiguredConfig | undefined => {
		const cfg = loadConfig(cwd);
		return cfg.root ? (cfg as ConfiguredConfig) : undefined;
	};

	registerConfigSection({
		id: "memory",
		label: "Memory",
		fields: [
			{
				path: ["memory", "root"],
				label: "Vault root",
				description: "Git repo / Obsidian vault. Only the global config is read for this.",
				kind: "text",
			},
			{
				path: ["memory", "agentDir"],
				label: "Agent folder",
				description:
					"Folder under the root where the agent writes (default Agent). Global config only.",
				kind: "text",
			},
			{
				path: ["memory", "projects"],
				label: "Projects folder",
				description:
					"Folder under the agent folder for project notes (default Projects). Global config only.",
				kind: "text",
			},
			{
				path: ["memory", "project"],
				label: "Project slug",
				description: "Override the project name derived from the git remote",
				kind: "text",
			},
			{
				path: ["memory", "autoInject"],
				label: "Inject into prompt",
				description: "Add overview, open handoffs and pinned notes to the system prompt",
				kind: "boolean",
			},
			{
				path: ["memory", "commitIntervalMinutes"],
				label: "Commit interval (minutes)",
				description: "0 commits only at session end (default 5)",
				kind: "number",
			},
			{
				path: ["memory", "push"],
				label: "Push",
				description: "session pushes at session end (default)",
				kind: "enum",
				values: ["session", "never"],
			},
			{
				path: ["memory", "injectBudgetChars"],
				label: "Injection budget (chars)",
				description: "Default 12000",
				kind: "number",
			},
			{
				path: ["memory", "summary", "enabled"],
				label: "Summary worker",
				description:
					"Refresh the Overview prose at session end (needs summary.model; default true)",
				kind: "boolean",
			},
			{
				path: ["memory", "summary", "model"],
				label: "Summary model",
				description:
					"provider/model for the summary worker. Unset skips it; never the session model",
				kind: "text",
			},
			{
				path: ["memory", "summary", "minChanges"],
				label: "Summary min changes",
				description: "Notes changed since the last summary before it runs (default 3)",
				kind: "number",
			},
			{
				path: ["memory", "summary", "timeoutSeconds"],
				label: "Summary timeout (seconds)",
				description: "Default 60",
				kind: "number",
			},
			{
				path: ["memory", "capture", "enabled"],
				label: "Capture worker",
				description:
					"Write notes from the live session in the background every few turns, before compaction and at session end (needs a model; default true)",
				kind: "boolean",
			},
			{
				path: ["memory", "capture", "model"],
				label: "Capture model",
				description:
					"provider/model for capture. Unset uses the summary model; with neither, capture is skipped",
				kind: "text",
			},
			{
				path: ["memory", "capture", "everyTurns"],
				label: "Capture every N turns",
				description: "Finished agent runs (one per user message) between capture runs (default 10)",
				kind: "number",
			},
			{
				path: ["memory", "capture", "maxNotes"],
				label: "Capture max notes",
				description: "Notes written per run, at most (default 3)",
				kind: "number",
			},
			{
				path: ["memory", "capture", "mode"],
				label: "Capture mode",
				description:
					"auto writes notes; stage puts them in the project Inbox/ for review (default auto)",
				kind: "enum",
				values: ['"auto"', '"stage"'],
			},
			{
				path: ["memory", "capture", "timeoutSeconds"],
				label: "Capture timeout (seconds)",
				description: "Default 60",
				kind: "number",
			},
			{
				path: ["memory", "consolidate", "enabled"],
				label: "Consolidate job",
				description:
					"Allow scheduled consolidation (needs a model and the decision model; default false). `pi-memory consolidate` runs it by hand",
				kind: "boolean",
			},
			{
				path: ["memory", "consolidate", "model"],
				label: "Consolidate model",
				description:
					"provider/model that writes merged notes. Unset uses the summary model; with neither, duplicates are only listed for review",
				kind: "text",
			},
			{
				path: ["memory", "consolidate", "mode"],
				label: "Consolidate mode",
				description:
					"auto applies verdicts above autoThreshold; review applies nothing and lists them in Inbox/ (default auto)",
				kind: "enum",
				values: ['"auto"', '"review"'],
			},
			{
				path: ["memory", "consolidate", "schedule"],
				label: "Consolidate schedule",
				description:
					"manual, daily, weekly or monthly: a session start or end (or `pi-memory timer install`) starts a whole-vault run when due (default manual)",
				kind: "enum",
				values: ['"manual"', '"daily"', '"weekly"', '"monthly"'],
			},
			{
				path: ["memory", "consolidate", "scheduleTime"],
				label: "Schedule time",
				description: "Local HH:MM for daily, weekly and monthly runs (default 03:00)",
				kind: "text",
			},
			{
				path: ["memory", "consolidate", "scheduleDay"],
				label: "Schedule weekday",
				description: "Weekly run day (default mon)",
				kind: "enum",
				values: ['"mon"', '"tue"', '"wed"', '"thu"', '"fri"', '"sat"', '"sun"'],
			},
			{
				path: ["memory", "consolidate", "scheduleDayOfMonth"],
				label: "Schedule day of month",
				description: "Monthly run day, 1-28 (default 1)",
				kind: "number",
			},
			{
				path: ["memory", "consolidate", "lifecycle", "delete"],
				label: "Delete archived notes",
				description:
					"Delete archived notes after their importance's number of days (default true; the first batch always needs your approval)",
				kind: "boolean",
			},
			{
				path: ["memory", "consolidate", "autoThreshold"],
				label: "Consolidate auto threshold",
				description: "Probability from which a verdict is applied, 0 to 1 (default 0.9)",
				kind: "number",
			},
			{
				path: ["memory", "consolidate", "reviewThreshold"],
				label: "Consolidate review threshold",
				description:
					"Probability from which an unapplied verdict is listed for review (default 0.6)",
				kind: "number",
			},
			{
				path: ["memory", "consolidate", "maxChanges"],
				label: "Consolidate max changes",
				description:
					"Cap on model-driven changes per run; the rest is listed for review. Unset: no cap",
				kind: "number",
			},
			{
				path: ["memory", "consolidate", "supersededDays"],
				label: "Consolidate superseded days",
				description: "Superseded notes older than this are archived (default 30)",
				kind: "number",
			},
			{
				path: ["memory", "consolidate", "logDays"],
				label: "Consolidate log days",
				description: "Session digests in Log/ older than this are archived (default 90)",
				kind: "number",
			},
			{
				path: ["memory", "consolidate", "logRetentionDays"],
				label: "Consolidate change-log retention (days)",
				description: "Daily change-log files older than this are deleted (default 15)",
				kind: "number",
			},
			{
				path: ["memory", "consolidate", "timeoutSeconds"],
				label: "Consolidate timeout (seconds)",
				description: "Per model call (default 120)",
				kind: "number",
			},
			{
				path: ["memory", "consolidate", "validate", "enabled"],
				label: "Consolidate validator",
				description:
					"Second pass: a separate model re-checks queued Inbox verdicts and applies those it confirms (needs validate.model; default false)",
				kind: "boolean",
			},
			{
				path: ["memory", "consolidate", "validate", "model"],
				label: "Consolidate validator model",
				description:
					"provider/model for the validator. No default and no fallback, so the check stays independent of the consolidate model",
				kind: "text",
			},
			{
				path: ["memory", "consolidate", "validate", "maxPerRun"],
				label: "Consolidate validator max per run",
				description: "Validator calls per project and run (default 20)",
				kind: "number",
			},
			{
				path: ["memory", "consolidate", "validate", "timeoutSeconds"],
				label: "Consolidate validator timeout (seconds)",
				description: "Per validator call (default 120)",
				kind: "number",
			},
			{
				path: ["memory", "embedding", "provider"],
				label: "Embedding provider",
				description:
					"onnx runs locally, http calls an OpenAI/Cohere-style endpoint, none turns it off. Falls back to skillIndex.embedding",
				kind: "enum",
				values: ['"onnx"', '"http"', '"none"'],
			},
			{
				path: ["memory", "embedding", "model"],
				label: "Embedding model",
				description: "Model id",
				kind: "text",
			},
			{
				path: ["memory", "embedding", "baseUrl"],
				label: "Embedding base URL",
				description: "Required for http",
				kind: "text",
			},
			{
				path: ["memory", "embedding", "apiKeyEnv"],
				label: "Embedding API key variable",
				description: "Name of the environment variable holding the key; never the key itself",
				kind: "text",
			},
			{
				path: ["memory", "reranker", "provider"],
				label: "Reranker provider",
				description:
					"onnx runs locally, http calls an OpenAI/Cohere-style endpoint, none turns it off. Falls back to skillIndex.reranker",
				kind: "enum",
				values: ['"onnx"', '"http"', '"none"'],
			},
			{
				path: ["memory", "reranker", "model"],
				label: "Reranker model",
				description: "Model id",
				kind: "text",
			},
			{
				path: ["memory", "reranker", "baseUrl"],
				label: "Reranker base URL",
				description: "Required for http",
				kind: "text",
			},
			{
				path: ["memory", "reranker", "apiKeyEnv"],
				label: "Reranker API key variable",
				description: "Name of the environment variable holding the key; never the key itself",
				kind: "text",
			},
			{
				path: ["memory", "decision", "enabled"],
				label: "Decision model",
				description:
					"System One checks on memory_write and memory_search (default false). Global config only",
				kind: "boolean",
			},
			{
				path: ["memory", "decision", "provider"],
				label: "Decision provider",
				description: "typesafe: any /v1/systemone endpoint; laya: local ONNX",
				kind: "enum",
				values: ['"typesafe"', '"laya"'],
			},
			{
				path: ["memory", "decision", "baseUrl"],
				label: "Decision base URL",
				description: "Endpoint serving /v1/systemone; unset uses TypeSafe",
				kind: "text",
			},
			{
				path: ["memory", "decision", "model"],
				label: "Decision model id",
				description: "Default jev-latest",
				kind: "text",
			},
			{
				path: ["memory", "decision", "apiKeyEnv"],
				label: "Decision API key variable",
				description: "Name of the environment variable holding the key",
				kind: "text",
			},
			{
				path: ["memory", "decision", "threshold"],
				label: "Decision threshold",
				description: "Probability at which a yes is acted on, 0 to 1 (default 0.5)",
				kind: "number",
			},
			{
				path: ["memory", "decision", "injectionThreshold"],
				label: "Injection threshold",
				description: "Probability at which a write is refused as injection, 0 to 1 (default 0.7)",
				kind: "number",
			},
		],
		example: {
			memory: {
				root: "~/Vault",
				agentDir: "Agent",
				projects: "Projects",
				autoInject: true,
				commitIntervalMinutes: 5,
				push: "session",
				injectBudgetChars: 12000,
				summary: { model: "anthropic/claude-haiku-5-5", minChanges: 3, timeoutSeconds: 60 },
				capture: { enabled: true, everyTurns: 10, maxNotes: 3, mode: "auto" },
				consolidate: { enabled: false, mode: "auto", schedule: "manual", autoThreshold: 0.9 },
				decision: {
					enabled: false,
					provider: "typesafe",
					model: "jev-latest",
					threshold: 0.5,
					injectionThreshold: 0.7,
				},
				embedding: { provider: "onnx", model: "Xenova/bge-small-en-v1.5" },
			},
		},
		summary: (ctx) => {
			const cfg = loadConfig(ctx.cwd);
			return cfg.root
				? `root ${cfg.root}; agent folder ${cfg.agentDir}; push ${cfg.push}; embedding ${cfg.embedding.provider}; capture ${cfg.capture.enabled ? `${cfg.capture.mode} every ${cfg.capture.everyTurns} turns` : "off"}; decision ${cfg.decision.enabled ? cfg.decision.provider : "off"}`
				: "memory.root is not set";
		},
	});

	const init = async (ctx: ExtensionCommandContext) => {
		const say = (lines: string[], level: "info" | "warning" | "error" = "info") =>
			ctx.ui.notify(lines.join("\n"), level);
		const cfg = configured(ctx.cwd);
		if (!cfg)
			return say(
				[
					"memory.root is not set. Add it to the global config (do not guess a location):",
					`  ${configPath("global", ctx.cwd)}`,
					'  { "memory": { "root": "~/Documents/Obsidian" } }',
					"Create the file with /rackrot-init or edit it with /rackrot-config memory, then run /memory-init again.",
				],
				"warning",
			);

		let info = inspectRoot(cfg.root);
		if (info.exists && !info.isDir) return say([`${cfg.root} is not a directory.`], "error");
		if (!info.exists) {
			if (!(await ctx.ui.confirm("Memory", `${cfg.root} does not exist. Create it?`))) return;
			mkdirSync(cfg.root, { recursive: true });
			info = inspectRoot(cfg.root);
		}
		const notes: string[] = [];
		if (info.obsidian)
			notes.push(
				`${cfg.root} is an existing Obsidian vault; only ${cfg.agentDir}/ will be written.`,
			);
		else if (info.childVaults.length)
			notes.push(
				`${cfg.root} has no .obsidian but contains vaults (${info.childVaults.join(", ")}). ${cfg.agentDir}/ will be created at the root, outside any of them. Consider pointing memory.root at one vault.`,
			);
		if (notes.length) say(notes, "warning");

		let init = false;
		let separateGitDir: string | undefined;
		if (!(await isRepoRoot(cfg.root))) {
			init = await ctx.ui.confirm("Memory", `${cfg.root} is not a git repo. Run git init -b main?`);
			if (init && info.cloud) {
				say(
					[
						`${cfg.root} looks like a ${info.cloud} folder. A .git directory inside synced folders is known to corrupt.`,
					],
					"warning",
				);
				if (
					await ctx.ui.confirm(
						"Memory",
						`Keep the git data outside the synced folder (git init --separate-git-dir)? Recommended for ${info.cloud}.`,
					)
				)
					separateGitDir = join(
						getAgentDir(),
						"rackrot",
						"memory",
						"git",
						`${basename(cfg.root)}.git`,
					);
			}
		} else if (info.cloud)
			say(
				[
					`${cfg.root} is inside a ${info.cloud} folder and already has .git. Syncing .git is known to corrupt; consider git init --separate-git-dir (an existing .git is not moved here).`,
				],
				"warning",
			);

		const { done, todo } = await setupVault(cfg, { init, separateGitDir });
		say([done.length ? `Done: ${done.join("; ")}` : "Vault already set up; nothing to change."]);
		if (todo.length) say(todo, "warning");
		say(await nextSteps(cfg));
	};

	pi.registerCommand("memory-init", {
		description:
			"Set up the memory vault: check the root, git init, agent folder, ignore lines, initial commit, next steps",
		handler: (_args, ctx) => init(ctx),
	});

	registerMemoryCommand(pi, {
		configured,
		get: (cwd) => get(cwd),
		init,
		summarize: (m, ctx, force) => summarize(m, ctx, force),
		capture: (m, ctx) =>
			withModel(
				ctx,
				m.cfg.capture.model ?? m.cfg.summary.model,
				m.cfg.capture.timeoutSeconds,
				(call) => captureNotes(m, call, ctx.sessionManager.getBranch()),
			),
	});

	if (!configured(process.cwd())) return;

	let memory: Promise<Memory> | undefined;
	let notify: (m: string, level: "info" | "warning" | "error") => void = () => {};
	const get = (cwd: string) => {
		if (memory) return memory;
		const opening = (async () => {
			const cfg = configured(cwd);
			if (!cfg) throw new Error("memory.root is not configured");
			return createMemory(cfg, cwd, { agentDir: getAgentDir(), notify: (m, l) => notify(m, l) });
		})();
		// A failed setup is not kept, so the next call tries again instead of failing until restart.
		opening.catch(() => {
			if (memory === opening) memory = undefined;
		});
		memory = opening;
		return memory;
	};

	registerTools(pi, get);

	pi.on("session_start", (_event, ctx) => {
		notify = (m, l) => ctx.ui.notify(m, l);
		void (async () => {
			try {
				const m = await get(ctx.cwd);
				m.sessionId = ctx.sessionManager.getSessionId();
				const missing = missingModels([m.cfg.embedding, m.cfg.reranker]);
				if (missing.length)
					notify(
						`memory: ${missing.join(", ")} will be downloaded from Hugging Face on first use (once)`,
						"info",
					);
				m.index.sync();
				kickEmbeddings(m);
				if (await m.sync.start()) {
					m.index.sync();
					kickEmbeddings(m);
				}
				await migrateLayout(m);
				if (consolidateDue(m)) spawnConsolidate(ctx.cwd);
			} catch (e) {
				notify(`memory: ${(e as Error).message}`, "error");
			}
		})();
	});

	pi.on("before_agent_start", async (event, ctx) => {
		const m = await get(ctx.cwd);
		if (!m.cfg.autoInject) return;
		(event.systemPromptOptions.sections ??= {}).memory = injectionFor(m);
	});

	// The cache is broken by compaction anyway, so this is the time to pick up changed notes.
	pi.on("session_before_compact", async (event, ctx) => {
		const m = await memory?.catch(() => undefined);
		if (m) void capture(m, ctx, event.branchEntries);
	});
	pi.on("session_compact", async () => {
		const m = await memory?.catch(() => undefined);
		if (m) resetInjection(m);
	});

	pi.on("tool_call", (event, ctx) => {
		const cfg = configured(ctx.cwd);
		if (!cfg || !(isToolCallEventType("write", event) || isToolCallEventType("edit", event)))
			return;
		const raw = event.input.path.replace(/^@/, "");
		const reason = guardReason(cfg, isAbsolute(raw) ? raw : resolve(ctx.cwd, raw));
		if (reason) return { block: true, reason };
	});

	/** Runs a one-shot model job once; never throws. `model` is unset when nothing is configured. */
	const withModel = async (
		ctx: ExtensionContext,
		model: ModelRef | undefined,
		timeoutSeconds: number,
		job: (call: Summarize) => Promise<string>,
	) => {
		if (!model) return "no model is configured";
		try {
			return await job((system, prompt) =>
				callModel(ctx, model, { system, prompt, maxTokens: 2000, timeoutSeconds }).then(
					(r) => r.text,
				),
			);
		} catch (e) {
			return `summary failed: ${(e as Error).message}`;
		}
	};
	const withSummaryModel = (
		m: Memory,
		ctx: ExtensionContext,
		job: (call: Summarize) => Promise<string>,
	) => withModel(ctx, m.cfg.summary.model, m.cfg.summary.timeoutSeconds, job);
	const summarize = (m: Memory, ctx: ExtensionContext, force: boolean) =>
		withSummaryModel(m, ctx, (call) => summarizeProject(m, call, { force }));

	/** One capture run over `entries`, at most one in flight; never throws. */
	const capture = (
		m: Memory,
		ctx: ExtensionContext,
		entries: ReturnType<ExtensionContext["sessionManager"]["getBranch"]>,
	) => {
		const { capture: cfg, summary } = m.cfg;
		if (!cfg.enabled || m.capture.running) return m.capture.running;
		const run = withModel(ctx, cfg.model ?? summary.model, cfg.timeoutSeconds, (call) =>
			captureNotes(m, call, entries),
		).then((result) => {
			if (result.startsWith("captured")) {
				try {
					ctx.ui.notify(`memory: ${result}`, "info");
				} catch {}
			}
		});
		m.capture.running = run.finally(() => {
			m.capture.running = undefined;
		});
		return m.capture.running;
	};

	pi.on("agent_end", async (_event, ctx) => {
		const m = await memory?.catch(() => undefined);
		if (!m?.cfg.capture.enabled || ++m.capture.turns < m.cfg.capture.everyTurns) return;
		m.capture.turns = 0;
		void capture(m, ctx, ctx.sessionManager.getBranch());
	});

	pi.registerCommand("memory-summarize", {
		description:
			"Rewrite this project's Overview prose now from its notes (needs memory.summary.model)",
		handler: async (_args, ctx) => {
			const m = await get(ctx.cwd);
			ctx.ui.notify(`memory: ${await summarize(m, ctx, true)}`, "info");
		},
	});

	pi.on("session_shutdown", async (_event, ctx) => {
		const m = await memory?.catch(() => undefined);
		memory = undefined;
		if (!m) return;
		const work = (async () => {
			// A final capture over what the last run did not see, before the summary reads the notes.
			await capture(m, ctx, ctx.sessionManager.getBranch());
			if (m.cfg.summary.enabled && m.cfg.summary.model) {
				const result = await summarize(m, ctx, false);
				if (/^(summary failed|rejected)/.test(result)) notify(`memory: ${result}`, "warning");
				if (m.sessionId) {
					const id = m.sessionId;
					const entries = ctx.sessionManager.getBranch();
					const digest = await withSummaryModel(m, ctx, (call) =>
						digestSession(m, call, { id, entries }),
					);
					if (/^(summary failed|rejected)/.test(digest)) notify(`memory: ${digest}`, "warning");
				}
			}
			await m.sync.finalize();
			await m.embedding;
		})().then(
			() => true,
			() => true,
		);
		// Quitting must not hang on a slow model or remote; what is left is committed by the next session.
		let timer: NodeJS.Timeout | undefined;
		const deadline = new Promise<boolean>((resolve) => {
			timer = setTimeout(() => resolve(false), SHUTDOWN_MS);
		});
		if (!(await Promise.race([work, deadline])))
			notify(
				`memory: sync did not finish within ${SHUTDOWN_MS / 1000}s; the next session commits what is left`,
				"warning",
			);
		clearTimeout(timer);
		if (consolidateDue(m)) spawnConsolidate(ctx.cwd);
		await m.decider?.close?.().catch(() => {});
		m.index.close();
	});
}
