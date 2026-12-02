import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import type { MemoryConfig } from "./config.ts";

const dir = () => join(homedir(), ".config", "systemd", "user");
const NAME = "pi-memory";

/** The systemd user units that run `pi-memory consolidate --all --scheduled` on the configured schedule. */
export function timerUnits(cfg: MemoryConfig & { root: string }) {
	const { schedule } = cfg.consolidate;
	if (schedule === "manual")
		throw new Error(
			"memory.consolidate.schedule is manual; set it to daily, weekly or monthly first",
		);
	const time = `${cfg.consolidate.scheduleTime}:00`;
	const calendar = {
		daily: `*-*-* ${time}`,
		weekly: `${cfg.consolidate.scheduleDay[0].toUpperCase()}${cfg.consolidate.scheduleDay.slice(1)} *-*-* ${time}`,
		monthly: `*-*-${String(cfg.consolidate.scheduleDayOfMonth).padStart(2, "0")} ${time}`,
	}[schedule];
	const cli = fileURLToPath(new URL("../bin/pi-memory.js", import.meta.url));
	return {
		service: `[Unit]\nDescription=Consolidate the pi-memory vault\n\n[Service]\nType=oneshot\nWorkingDirectory=${cfg.root}\nEnvironment="PI_CODING_AGENT_DIR=${getAgentDir()}"\nExecStart="${process.execPath}" "${cli}" consolidate --all --scheduled\n`,
		timer: `[Unit]\nDescription=Run pi-memory consolidation ${schedule}\n\n[Timer]\nOnCalendar=${calendar}\nPersistent=true\n\n[Install]\nWantedBy=timers.target\n`,
	};
}

// Piped, not inherited: this also runs inside pi's terminal UI. A failure's message carries stderr.
const ctl = (...args: string[]) =>
	execFileSync("systemctl", ["--user", ...args], { stdio: ["ignore", "pipe", "pipe"] });

export const timerInstalled = () => existsSync(join(dir(), `${NAME}.timer`));

export function installTimer(cfg: MemoryConfig & { root: string }) {
	const units = timerUnits(cfg);
	mkdirSync(dir(), { recursive: true });
	writeFileSync(join(dir(), `${NAME}.service`), units.service);
	writeFileSync(join(dir(), `${NAME}.timer`), units.timer);
	ctl("daemon-reload");
	ctl("enable", "--now", `${NAME}.timer`);
}

export function removeTimer() {
	ctl("disable", "--now", `${NAME}.timer`);
	for (const ext of ["service", "timer"]) rmSync(join(dir(), `${NAME}.${ext}`), { force: true });
	ctl("daemon-reload");
}
