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
	"usage: pi-memory consolidate [--project <slug>] [--all] [--full] [--scheduled] [--dry-run]\n       pi-memory migrate\n       pi-memory timer install|remove";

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
		},
	});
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
