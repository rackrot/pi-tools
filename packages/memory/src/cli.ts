#!/usr/bin/env node
import { join } from "node:path";
import { parseArgs } from "node:util";
import { getAgentDir, ModelRegistry, ModelRuntime } from "@earendil-works/pi-coding-agent";
import { loadConfig } from "./config.ts";
import { consolidateModels, projectSlugs, runConsolidate } from "./consolidate.ts";
import { migrateLayout } from "./migrate.ts";
import { installTimer, removeTimer } from "./timer.ts";
import { createMemory } from "./tools.ts";
import type { ConfiguredConfig } from "./vault.ts";

const USAGE =
	"usage: pi-memory <consolidate|migrate|timer> [options]  (pi-memory --help for details)";

const HELP = `pi-memory: maintenance commands for the pi memory vault

USAGE
  pi-memory consolidate [--project <slug>] [--all] [--full] [--scheduled] [--dry-run]
  pi-memory migrate
  pi-memory timer install | remove
  pi-memory --help | -h

COMMANDS
  consolidate   Clean up agent notes in one run, under one lease and one commit: archive or
                supersede stale notes, apply usage promotion and decay, backfill tags, merge small
                notes that share a tag, and queue model-judged changes for review. Nothing is ever
                deleted outright; \`git revert\` of the single "consolidate memory" commit undoes a run.
                Needs a consolidate or summary model (memory.consolidate.model / memory.summary.model).
  migrate       One-time, idempotent move of loose agent notes into User/ and Global/ (layout v2).
                Also runs automatically at session start.
  timer         install: write ~/.config/systemd/user/pi-memory.{service,timer} from the schedule
                settings and enable the timer. remove: undo it. install refuses while
                memory.consolidate.schedule is "manual".

CONSOLIDATE OPTIONS
  --project <slug>  Only this project's notes. Default: every project folder.
  --all             Also consolidate the Global and User tiers, after the projects.
  --full            Whole-vault run where the model reviews every note. Without it a whole-vault run
                    is incremental: only notes changed or used since the last run, plus notes sharing
                    a tag with them. The first run of a calendar month is full anyway.
  --scheduled       Used by the timer and session hooks: re-checks under the lease that a scheduled
                    slot is due, so two triggers never double-run.
  --dry-run         Report what would change without applying it.
  -h, --help        Show this help.

CONFIGURATION
  Read from the global rackrot config (and the project layer where noted). memory.root must be set.
    memory.root                              vault location (global layer only)
    memory.consolidate.model                 model for judgements (provider/id, not an alias)
    memory.consolidate.mode                  auto | review
    memory.consolidate.schedule              manual | daily | weekly | monthly
    memory.consolidate.scheduleTime          local HH:MM (default 03:00)
    memory.consolidate.scheduleDay           mon..sun, weekly runs
    memory.consolidate.scheduleDayOfMonth    1-28, monthly runs
    memory.consolidate.autoThreshold         probability at or above which a verdict is applied (0.9)
    memory.consolidate.reviewThreshold       probability at or above which it is queued for review (0.6)
    memory.consolidate.maxChanges            optional cap on model-driven changes per run
    memory.tags.vocabulary                   extra tags offered to the models (JSON only)
  See the package README for every setting.

FILES
  <root>/Agent/.consolidate/state.json   vault-wide state (lastRun, lastFull, layoutVersion)
  <root>/Agent/.consolidate/lease.json   lock: only one consolidation runs at a time
  <scope>/Inbox/Consolidation *.md       review items; resolve them with /memory review in pi

EXIT STATUS
  0 on success, 1 on a usage or configuration error or a failed run.
`;

async function main(argv: string[]) {
	const { positionals, values } = parseArgs({
		args: argv,
		allowPositionals: true,
		options: {
			project: { type: "string" },
			"dry-run": { type: "boolean" },
			all: { type: "boolean" },
			full: { type: "boolean" },
			scheduled: { type: "boolean" },
			help: { type: "boolean", short: "h" },
		},
	});
	if (values.help || positionals[0] === "help") {
		console.log(HELP);
		return;
	}
	if (!["consolidate", "migrate", "timer"].includes(positionals[0])) throw new Error(USAGE);
	const cwd = process.cwd();
	const agentDir = getAgentDir();
	const cfg = loadConfig(cwd, agentDir);
	if (!cfg.root) throw new Error("memory.root is not set in the global rackrot config");
	if (positionals[0] === "timer") {
		if (positionals[1] === "install") installTimer(cfg as ConfiguredConfig);
		else if (positionals[1] === "remove") removeTimer();
		else throw new Error(USAGE);
		return;
	}
	const m = await createMemory(cfg as ConfiguredConfig, cwd, {
		agentDir,
		notify: (message) => console.error(message),
	});
	// Writes must not start background embedding in a short-lived process.
	m.embedder = m.reranker = undefined;
	try {
		if (positionals[0] === "migrate") {
			console.log(await migrateLayout(m));
			return;
		}
		const modelRegistry = new ModelRegistry(
			await ModelRuntime.create({
				authPath: join(agentDir, "auth.json"),
				modelsPath: join(agentDir, "models.json"),
			}),
		);
		const { call, validate } = consolidateModels({ modelRegistry }, cfg.consolidate);
		const projects = values.project !== undefined ? [values.project] : projectSlugs(m);
		console.log(
			await runConsolidate(m, projects, {
				dryRun: values["dry-run"],
				all: values.all,
				full: values.full,
				scheduled: values.scheduled,
				call,
				validate,
			}),
		);
	} finally {
		await m.decider?.close?.().catch(() => {});
		m.index.close();
	}
}

main(process.argv.slice(2)).then(
	() => process.exit(0),
	(e) => {
		console.error((e as Error).message);
		process.exit(1);
	},
);
