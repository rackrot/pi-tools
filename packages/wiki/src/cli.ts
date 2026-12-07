#!/usr/bin/env node
import { join } from "node:path";
import { parseArgs } from "node:util";
import { getAgentDir, ModelRegistry, ModelRuntime } from "@earendil-works/pi-coding-agent";
import { loadConfig } from "./config.ts";
import { modelDeps, readFailed, readQueue } from "./drain.ts";
import { applyReview, listReviews, rejectReview, reviewPath } from "./ingest.ts";
import { initWiki } from "./init.ts";
import { lintWiki } from "./lint.ts";
import { drainAndSynthesize } from "./synthesize.ts";
import { installTimer, removeTimer, timerInstalled } from "./timer.ts";
import { openWiki } from "./wiki.ts";

const HELP = `pi-wiki: maintenance commands for the pi wiki

USAGE
  pi-wiki init
  pi-wiki drain [--dry-run]
  pi-wiki status
  pi-wiki review [list | show <session> | apply <session> | reject <session>]
  pi-wiki lint
  pi-wiki timer install | remove
  pi-wiki --help | -h

COMMANDS
  init     Create the wiki folder (index, log, Bases file). Safe to re-run.
  drain    Ingest queued sessions, oldest first, with wiki.model, under a lease. Stops after
           wiki.maxCharsPerRun transcript characters; the rest stays queued. Then, once the
           queue ran through, one synthesis pass promotes subjects recurring across source pages
           into topic and entity pages (skipped when the source pages are unchanged). --dry-run
           lists what would be ingested and writes nothing.
  status   Queue length, failed sessions and proposals waiting for review.
  review   Proposals that were over wiki.maxPagesPerIngest: list, show, apply or reject one.
  lint     Check the wiki; exit status 1 when any finding is an error.
  timer    install: write ~/.config/systemd/user/pi-wiki-drain.{service,timer} from wiki.schedule
           (and scheduleTime, scheduleDay, scheduleDayOfMonth) and enable the timer, which runs
           "pi-wiki drain". remove: undo it. install refuses while wiki.schedule is "manual".

Needs memory.root, and for drain wiki.model (provider/id, not an alias), in the global rackrot config.
`;

async function main(argv: string[]) {
	const { positionals, values } = parseArgs({
		args: argv,
		allowPositionals: true,
		options: { "dry-run": { type: "boolean" }, help: { type: "boolean", short: "h" } },
	});
	const [cmd, sub, arg] = positionals;
	if (values.help || cmd === "help" || !cmd) {
		console.log(HELP);
		return;
	}
	const agentDir = getAgentDir();
	const cfg = loadConfig(process.cwd(), agentDir);
	const w = openWiki(cfg);

	if (cmd === "init") {
		const { done, todo } = await initWiki(w);
		console.log([...(done.length ? done : ["wiki already set up"]), ...todo].join("\n"));
	} else if (cmd === "timer") {
		if (sub === "install" && cfg.root) installTimer({ ...cfg, root: cfg.root });
		else if (sub === "install") throw new Error("memory.root is not set");
		else if (sub === "remove") removeTimer();
		else throw new Error("usage: pi-wiki timer install|remove");
		console.log(`timer ${sub}ed`);
	} else if (cmd === "status") {
		console.log(
			`schedule: ${cfg.schedule}; timer: ${timerInstalled() ? "installed" : "not installed"}`,
		);
		const failed = Object.entries(readFailed(w));
		console.log(`queued: ${readQueue(w).length}`);
		console.log(`failed: ${failed.length}`);
		for (const [id, f] of failed)
			console.log(`  ${id.slice(0, 8)} ${f.at}: ${f.reasons.join("; ")}`);
		const reviews = listReviews(w);
		console.log(`review: ${reviews.length}`);
		for (const r of reviews) console.log(`  ${r.session}: ${r.reason}`);
	} else if (cmd === "review") {
		const need = () => {
			if (!arg) throw new Error("usage: pi-wiki review <list|show|apply|reject> [session]");
			return arg;
		};
		if (!sub || sub === "list") {
			for (const r of listReviews(w)) console.log(`${r.session}\t${r.reason}`);
		} else if (sub === "show") {
			console.log(
				JSON.stringify(
					listReviews(w).find((r) => r.session === need()),
					null,
					2,
				),
			);
		} else if (sub === "apply") {
			const r = await applyReview(w, need(), {});
			console.log(r.status === "rejected" ? `rejected: ${r.reasons.join("; ")}` : r.status);
			if (r.status === "rejected") process.exitCode = 1;
		} else if (sub === "reject") {
			rejectReview(w, need());
			console.log(`dropped ${reviewPath(w, need())}`);
		} else throw new Error("usage: pi-wiki review <list|show|apply|reject> [session]");
	} else if (cmd === "lint") {
		const { findings } = lintWiki(w.dir);
		for (const f of findings) console.log(`${f.severity}\t${f.path}\t${f.message}`);
		if (findings.some((f) => f.severity === "error")) process.exitCode = 1;
	} else if (cmd === "drain") {
		const modelRegistry = values["dry-run"]
			? undefined
			: new ModelRegistry(
					await ModelRuntime.create({
						authPath: join(agentDir, "auth.json"),
						modelsPath: join(agentDir, "models.json"),
					}),
				);
		const deps = modelRegistry
			? modelDeps(cfg, { modelRegistry })
			: { modelName: "", model: async () => "" };
		const r = await drainAndSynthesize(w, deps, {
			maxChars: cfg.maxCharsPerRun,
			dryRun: values["dry-run"],
		});
		console.log([...r.lines, `processed ${r.processed}, ${r.left} left in queue`].join("\n"));
	} else throw new Error("usage: pi-wiki <init|drain|status|review|lint|timer> (pi-wiki --help)");
}

main(process.argv.slice(2)).then(
	() => process.exit(process.exitCode ?? 0),
	(e) => {
		console.error((e as Error).message);
		process.exit(1);
	},
);
