#!/usr/bin/env node
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { getAgentDir, ModelRegistry, ModelRuntime } from "@earendil-works/pi-coding-agent";
import { callModel, type ModelRef } from "@rackrot/pi-core/model-call";
import { loadConfig } from "./config.ts";
import { runConsolidate } from "./consolidate.ts";
import { migrateLayout } from "./migrate.ts";
import type { Summarize } from "./summary.ts";
import { installTimer, removeTimer } from "./timer.ts";
import { createMemory } from "./tools.ts";
import { type ConfiguredConfig, projectRel } from "./vault.ts";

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
		const { model, timeoutSeconds, validate: v } = cfg.consolidate;
		const modelRegistry = new ModelRegistry(
			await ModelRuntime.create({
				authPath: join(agentDir, "auth.json"),
				modelsPath: join(agentDir, "models.json"),
			}),
		);
		const caller =
			(ref: ModelRef, timeout: number): Summarize =>
			(system, prompt) =>
				callModel({ modelRegistry }, ref, {
					system,
					prompt,
					maxTokens: 2000,
					timeoutSeconds: timeout,
				}).then((r) => r.text);
		const call = model && caller(model, timeoutSeconds);
		const validate = v.enabled && v.model ? caller(v.model, v.timeoutSeconds) : undefined;
		const root = join(cfg.root, projectRel(cfg, ""));
		const projects =
			values.project !== undefined
				? [values.project]
				: readdirSync(root, { withFileTypes: true })
						.filter((e) => e.isDirectory())
						.map((e) => e.name);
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
