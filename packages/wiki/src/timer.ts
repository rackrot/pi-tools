import { fileURLToPath } from "node:url";
import type { Schedule } from "@rackrot/pi-core/timer";
import {
	installTimer as install,
	timerInstalled as installed,
	removeTimer as remove,
	type TimerSpec,
	timerUnits as units,
} from "@rackrot/pi-core/timer";
import type { WikiConfig } from "./config.ts";

const NAME = "pi-wiki-drain";

const spec = (cfg: WikiConfig & Schedule & { root: string }): TimerSpec => ({
	name: NAME,
	setting: "wiki.schedule",
	what: "Ingest queued sessions into the pi wiki",
	job: "pi-wiki drain",
	workingDirectory: cfg.root,
	cli: fileURLToPath(new URL("../bin/pi-wiki.js", import.meta.url)),
	args: ["drain"],
});

/** The systemd user units that run `pi-wiki drain` on the configured schedule. */
export const timerUnits = (cfg: WikiConfig & Schedule & { root: string }) => units(spec(cfg), cfg);
export const timerInstalled = () => installed(NAME);
export const installTimer = (cfg: WikiConfig & Schedule & { root: string }) =>
	install(spec(cfg), cfg);
export const removeTimer = () => remove(NAME);
