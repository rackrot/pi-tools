import { fileURLToPath } from "node:url";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import {
	installTimer as install,
	timerInstalled as installed,
	removeTimer as remove,
	type TimerSpec,
	timerUnits as units,
} from "@rackrot/pi-core/timer";
import type { ResearchConfig } from "./config.ts";

const NAME = "pi-research-check";

const spec = (): TimerSpec => ({
	name: NAME,
	setting: "research.check.schedule",
	what: "Check recorded research against the latest package versions",
	job: "pi-research check",
	workingDirectory: getAgentDir(),
	cli: fileURLToPath(new URL("../bin/pi-research.js", import.meta.url)),
	args: ["check"],
});

/** The systemd user units that run `pi-research check` on the configured schedule. */
export const timerUnits = (cfg: ResearchConfig) => units(spec(), cfg.check);
export const timerInstalled = () => installed(NAME);
export const installTimer = (cfg: ResearchConfig) => install(spec(), cfg.check);
export const removeTimer = () => remove(NAME);
