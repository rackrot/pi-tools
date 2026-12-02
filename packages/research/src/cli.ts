#!/usr/bin/env node
import { parseArgs } from "node:util";
import { formatCheck, runCheck } from "./check.ts";
import { loadConfig } from "./config.ts";
import { ResearchDb } from "./db.ts";
import { createRegistry } from "./registry.ts";
import { dbPath } from "./runtime.ts";
import { installTimer, removeTimer } from "./timer.ts";

const HELP = `pi-research: maintenance commands for recorded research

USAGE
  pi-research check
  pi-research timer install | remove
  pi-research --help | -h

COMMANDS
  check   Look up the latest registry version of every recorded package and framework, in every
          project, and store it beside the entry so searches can flag entries that are behind. Makes
          network requests and no model call; never changes when or at which version an entry was
          researched. A package that failed is not retried for a day.
  timer   install: write ~/.config/systemd/user/pi-research-check.{service,timer} from
          research.check.schedule and enable the timer. remove: undo it. install refuses while the
          schedule is "manual".`;

const { positionals, values } = parseArgs({
	allowPositionals: true,
	options: { help: { type: "boolean", short: "h" } },
});
const [cmd, sub] = positionals;

try {
	if (values.help || !cmd) {
		console.log(HELP);
	} else if (cmd === "check") {
		const cfg = loadConfig(process.cwd());
		const db = new ResearchDb(dbPath());
		try {
			console.log(
				formatCheck(
					await runCheck(
						db,
						createRegistry({ email: cfg.email, githubToken: process.env.GITHUB_TOKEN }),
					),
				),
			);
		} finally {
			db.close();
		}
	} else if (cmd === "timer" && (sub === "install" || sub === "remove")) {
		if (sub === "install") installTimer(loadConfig(process.cwd()));
		else removeTimer();
		console.log(`timer ${sub}ed`);
	} else {
		console.error(
			"usage: pi-research <check|timer install|timer remove>  (pi-research --help for details)",
		);
		process.exitCode = 1;
	}
} catch (e) {
	console.error(`pi-research: ${(e as Error).message}`);
	process.exitCode = 1;
}
