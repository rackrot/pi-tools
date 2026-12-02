import { fileURLToPath } from "node:url";
import {
	installTimer as install,
	timerInstalled as installed,
	removeTimer as remove,
	type TimerSpec,
	timerUnits as units,
} from "@rackrot/pi-core/timer";
import type { MemoryConfig } from "./config.ts";

const NAME = "pi-memory";

const spec = (cfg: MemoryConfig & { root: string }): TimerSpec => ({
	name: NAME,
	setting: "memory.consolidate.schedule",
	what: "Consolidate the pi-memory vault",
	job: "pi-memory consolidation",
	workingDirectory: cfg.root,
	cli: fileURLToPath(new URL("../bin/pi-memory.js", import.meta.url)),
	args: ["consolidate", "--all", "--scheduled"],
});

/** The systemd user units that run `pi-memory consolidate --all --scheduled` on the configured schedule. */
export const timerUnits = (cfg: MemoryConfig & { root: string }) =>
	units(spec(cfg), cfg.consolidate);
export const timerInstalled = () => installed(NAME);
export const installTimer = (cfg: MemoryConfig & { root: string }) =>
	install(spec(cfg), cfg.consolidate);
export const removeTimer = () => remove(NAME);
