import { existsSync } from "node:fs";
import { hostname } from "node:os";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { registerConfigSection } from "@rackrot/pi-core/config-ui";
import { loadConfig } from "./config.ts";
import { modelDeps } from "./drain.ts";
import { initWiki } from "./init.ts";
import { drainAndSynthesize } from "./synthesize.ts";
import { installTimer, removeTimer } from "./timer.ts";
import { enqueue, openWiki } from "./wiki.ts";

/**
 * Builds a wiki from session transcripts inside the pi-memory vault. This slice only queues
 * finished sessions and sets the wiki folder up; ingesting runs only on /wiki-drain or `pi-wiki drain`.
 */
export default function (pi: ExtensionAPI) {
	registerConfigSection({
		id: "wiki",
		label: "Wiki",
		fields: [
			{
				path: ["wiki", "enabled"],
				label: "Enabled",
				description: "Queue finished sessions for the wiki",
				kind: "boolean",
			},
			{
				path: ["wiki", "name"],
				label: "Folder name",
				description: "Wiki folder under memory.root (default Wiki). Global config only.",
				kind: "text",
			},
			{
				path: ["wiki", "model"],
				label: "Model",
				description:
					"Concrete provider/model that writes pages; never an alias, never the session model",
				kind: "text",
			},
			{
				path: ["wiki", "maxCharsPerRun"],
				label: "Max characters per drain",
				description:
					"Transcript characters ingested per /wiki-drain; the rest stays queued (default 120000)",
				kind: "number",
			},
			{
				path: ["wiki", "maxPagesPerIngest"],
				label: "Max pages per ingest",
				description: "A proposal with more pages waits for review (default 10)",
				kind: "number",
			},
			{
				path: ["wiki", "schedule"],
				label: "Drain schedule",
				description:
					"manual, daily, weekly or monthly: `/wiki-timer install` or `pi-wiki timer install` sets up the systemd timer that runs `pi-wiki drain` (default manual)",
				kind: "enum",
				values: ["manual", "daily", "weekly", "monthly"],
			},
			{
				path: ["wiki", "scheduleTime"],
				label: "Schedule time",
				description: "Local HH:MM for daily, weekly and monthly runs (default 03:00)",
				kind: "text",
			},
			{
				path: ["wiki", "scheduleDay"],
				label: "Schedule weekday",
				description: "Weekly run day (default mon)",
				kind: "enum",
				values: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
			},
			{
				path: ["wiki", "scheduleDayOfMonth"],
				label: "Schedule day of month",
				description: "Monthly run day, 1-28 (default 1)",
				kind: "number",
			},
		],
		example: { wiki: { enabled: false, name: "Wiki", maxPagesPerIngest: 10 } },
		summary: (ctx) => {
			const cfg = loadConfig(ctx.cwd);
			return `${cfg.enabled ? "on" : "off"}; folder ${cfg.root ? `${cfg.root}/${cfg.name}` : "(memory.root not set)"}; model ${cfg.model?.model ?? "(not set)"}`;
		},
	});

	pi.registerCommand("wiki-init", {
		description: "Create the wiki folder: root index, log, Bases file, git ignore for the queue",
		handler: async (_args, ctx) => {
			try {
				const { done, todo } = await initWiki(openWiki(loadConfig(ctx.cwd)));
				ctx.ui.notify(
					[...(done.length ? done : ["wiki already set up"]), ...todo].join("\n"),
					todo.length ? "warning" : "info",
				);
			} catch (e) {
				ctx.ui.notify(`wiki: ${(e as Error).message}`, "error");
			}
		},
	});

	pi.registerCommand("wiki-drain", {
		description:
			"Ingest queued sessions into the wiki with wiki.model, then synthesize topic pages (explicit; never runs on its own)",
		handler: async (_args, ctx) => {
			try {
				const cfg = loadConfig(ctx.cwd);
				const r = await drainAndSynthesize(openWiki(cfg), modelDeps(cfg, ctx), {
					maxChars: cfg.maxCharsPerRun,
				});
				ctx.ui.notify(
					[...r.lines, `processed ${r.processed}, ${r.left} left in queue`].join("\n"),
					"info",
				);
			} catch (e) {
				ctx.ui.notify(`wiki: ${(e as Error).message}`, "error");
			}
		},
	});

	pi.registerCommand("wiki-timer", {
		description: "install | remove the systemd timer that runs `pi-wiki drain` on wiki.schedule",
		handler: async (args, ctx) => {
			const action = args.trim();
			try {
				const cfg = loadConfig(ctx.cwd);
				if (action === "install" && cfg.root) installTimer({ ...cfg, root: cfg.root });
				else if (action === "install") throw new Error("memory.root is not set");
				else if (action === "remove") removeTimer();
				else return ctx.ui.notify("usage: /wiki-timer install|remove", "warning");
				ctx.ui.notify(`timer ${action}ed`, "info");
			} catch (e) {
				ctx.ui.notify(`wiki: ${(e as Error).message}`, "error");
			}
		},
	});

	pi.on("session_shutdown", (_event, ctx) => {
		const cfg = loadConfig(ctx.cwd);
		if (!cfg.enabled || !cfg.root) return;
		try {
			const sm = ctx.sessionManager;
			// pi writes the session file with the first message, and an in-memory session has none.
			const file = sm.getSessionFile();
			if (!file || !existsSync(file)) return;
			enqueue(openWiki(cfg), {
				id: sm.getSessionId(),
				file,
				host: hostname(),
				cwd: ctx.cwd,
				at: new Date().toISOString(),
			});
		} catch {
			// The queue is best effort: a session that is not queued is simply not ingested.
		}
	});
}
