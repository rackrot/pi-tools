import type { ExtensionAPI, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import {
	consolidateModels,
	pendingItems,
	projectNotes,
	projectSlugs,
	readVaultState,
	runConsolidate,
	scopeDirs,
	scopeOf,
} from "./consolidate.ts";
import { effectiveImportance, lastUsed } from "./lifecycle.ts";
import { migrateLayout } from "./migrate.ts";
import { runReview } from "./review.ts";
import { installTimer, removeTimer, timerInstalled } from "./timer.ts";
import { kickEmbeddings, type Memory } from "./tools.ts";
import type { ConfiguredConfig } from "./vault.ts";

export interface CommandDeps {
	configured(cwd: string): ConfiguredConfig | undefined;
	get(cwd: string): Promise<Memory>;
	init(ctx: ExtensionCommandContext): Promise<void>;
	summarize(m: Memory, ctx: ExtensionCommandContext, force: boolean): Promise<string>;
	capture(m: Memory, ctx: ExtensionCommandContext): Promise<string>;
}

const SUBS: Record<string, string> = {
	consolidate: "Run consolidation now (--dry-run, --all for User/Global too, --full)",
	review: "Walk the pending review items: approve, reject or skip",
	prune: "Archive, delete and re-score by importance and use now (no model)",
	sync: "Commit, pull and push the vault now",
	reindex: "Rebuild the search index from the files",
	capture: "Run the capture worker over this session now",
	status: "Notes by tier and importance, pending reviews, schedule",
	migrate: "Move loose agent notes into User/ and Global/",
	timer: "install | remove the systemd timer for scheduled consolidation",
	init: "Set up the memory vault",
	summarize: "Rewrite this project's Overview prose now",
};
const FLAGS = ["--dry-run", "--all", "--full"];

/** Notes by tier and effective importance, plus what is waiting: pending reviews, archive candidates, schedule. */
function status(m: Memory): string {
	const used = lastUsed(m);
	const now = Date.now();
	const tiers: Record<string, number[]> = { project: [], user: [], global: [] };
	let archiveSoon = 0;
	let pending = 0;
	for (const dir of scopeDirs(m)) {
		const { tier } = scopeOf(m, dir);
		pending += pendingItems(m, dir).length;
		for (const n of projectNotes(m, dir)) {
			const score = effectiveImportance(n.fm, used.get(n.rel), n.mtime, now, m.cfg.consolidate);
			if (score < 1) archiveSoon++;
			const bucket = Math.max(1, Math.min(5, Math.round(score)));
			tiers[tier][bucket] = (tiers[tier][bucket] ?? 0) + 1;
		}
	}
	const state = readVaultState(m);
	const row = (tier: string) => {
		const c = tiers[tier];
		const total = c.reduce((a, b) => a + b, 0);
		return `${tier}: ${total} notes (importance ${[5, 4, 3, 2, 1].map((i) => `${i}:${c[i] ?? 0}`).join(" ")})`;
	};
	return [
		row("project"),
		row("user"),
		row("global"),
		`pending review items: ${pending}; will archive at the next run: ${archiveSoon}`,
		`schedule: ${m.cfg.consolidate.schedule}; last run: ${state.lastRun ?? "never"}; last full: ${state.lastFull ?? "never"}; timer: ${timerInstalled() ? "installed" : "not installed"}`,
	].join("\n");
}

/** `/memory <sub>`: every maintenance step by hand. `/memory-init` and `/memory-summarize` stay as aliases. */
export function registerMemoryCommand(pi: ExtensionAPI, deps: CommandDeps) {
	const handler = async (args: string, ctx: ExtensionCommandContext) => {
		const [sub = "", ...rest] = args.trim().split(/\s+/).filter(Boolean);
		const say = (text: string, level: "info" | "warning" | "error" = "info") =>
			ctx.ui.notify(text, level);
		if (sub === "init") return deps.init(ctx);
		if (!(sub in SUBS))
			return say(
				`usage: /memory <sub>\n${Object.entries(SUBS)
					.map(([k, v]) => `  ${k}: ${v}`)
					.join("\n")}`,
			);
		const cfg = deps.configured(ctx.cwd);
		if (!cfg) return say("memory.root is not set; run /memory init", "warning");
		try {
			const m = await deps.get(ctx.cwd);
			const opts = {
				dryRun: rest.includes("--dry-run"),
				all: rest.includes("--all"),
				full: rest.includes("--full"),
			};
			switch (sub) {
				case "consolidate": {
					const { call, validate } = consolidateModels(ctx, cfg.consolidate);
					return say(await runConsolidate(m, projectSlugs(m), { ...opts, call, validate }));
				}
				case "prune":
					return say(await runConsolidate(m, projectSlugs(m), { ...opts, all: true, prune: true }));
				case "review": {
					const { call } = consolidateModels(ctx, cfg.consolidate);
					return say(await runReview(m, ctx.ui, ctx.hasUI, call));
				}
				case "sync":
					return say(await m.sync.syncNow());
				case "reindex":
					m.index.reset();
					m.index.sync();
					kickEmbeddings(m);
					return say("search index rebuilt; embeddings are recomputed in the background");
				case "capture":
					return say(await deps.capture(m, ctx));
				case "status":
					return say(status(m));
				case "migrate":
					return say(await migrateLayout(m));
				case "timer":
					if (rest[0] === "install") installTimer(cfg);
					else if (rest[0] === "remove") removeTimer();
					else return say("usage: /memory timer install|remove", "warning");
					return say(`timer ${rest[0]}ed`);
				case "summarize":
					return say(await deps.summarize(m, ctx, true));
			}
		} catch (e) {
			say(`memory ${sub}: ${(e as Error).message}`, "error");
		}
	};

	pi.registerCommand("memory", {
		description: `Memory maintenance: ${Object.keys(SUBS).join(", ")}`,
		getArgumentCompletions: (prefix) => {
			const tokens = prefix.split(/\s+/);
			const done = tokens.slice(0, -1).join(" ");
			const last = tokens.at(-1) ?? "";
			const options: [string, string][] =
				tokens.length === 1
					? Object.entries(SUBS)
					: tokens[0] === "consolidate"
						? FLAGS.map((f) => [f, ""])
						: tokens[0] === "timer" && tokens.length === 2
							? [
									["install", ""],
									["remove", ""],
								]
							: [];
			const items = options
				.filter(([name]) => name.startsWith(last))
				.map(([name, description]) => ({
					value: `${done ? `${done} ` : ""}${name}`,
					label: name,
					description,
				}));
			return items.length ? items : null;
		},
		handler,
	});
}
