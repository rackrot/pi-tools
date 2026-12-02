import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";

export const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

/** The `schedule*` settings shared by every package that runs a job from a systemd user timer. */
export interface Schedule {
	/** `manual` never runs on its own. */
	schedule: "manual" | "daily" | "weekly" | "monthly";
	/** Local `HH:MM` the daily, weekly and monthly runs start at. */
	scheduleTime: string;
	/** Weekday of the weekly run. */
	scheduleDay: (typeof WEEKDAYS)[number];
	/** Day of the monthly run; capped at 28 so every month has it. */
	scheduleDayOfMonth: number;
}

/** Reads the schedule keys from config objects, lowest priority first; invalid values are ignored. */
export function parseSchedule(layers: Record<string, unknown>[]): Schedule {
	const pick = <T>(f: (j: Record<string, unknown>) => T | undefined) =>
		layers.map(f).reduce((a, b) => b ?? a);
	return {
		schedule:
			pick((j) =>
				j.schedule === "manual" ||
				j.schedule === "daily" ||
				j.schedule === "weekly" ||
				j.schedule === "monthly"
					? j.schedule
					: undefined,
			) ?? "manual",
		scheduleTime:
			pick((j) =>
				typeof j.scheduleTime === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(j.scheduleTime)
					? j.scheduleTime
					: undefined,
			) ?? "03:00",
		scheduleDay: pick((j) => WEEKDAYS.find((d) => d === j.scheduleDay)) ?? "mon",
		scheduleDayOfMonth:
			pick((j) =>
				Number.isInteger(j.scheduleDayOfMonth) &&
				(j.scheduleDayOfMonth as number) > 0 &&
				(j.scheduleDayOfMonth as number) <= 28
					? (j.scheduleDayOfMonth as number)
					: undefined,
			) ?? 1,
	};
}

export interface TimerSpec {
	/** Unit base name: `<name>.service` and `<name>.timer`. */
	name: string;
	/** Setting path shown when the schedule is manual, e.g. `memory.consolidate.schedule`. */
	setting: string;
	/** Used in the unit descriptions: "Consolidate the pi-memory vault" / "consolidation". */
	job: string;
	what: string;
	workingDirectory: string;
	/** Absolute path of the bin script; run with the current node. */
	cli: string;
	args: string[];
}

const dir = () => join(homedir(), ".config", "systemd", "user");

/** The systemd user units that run the job on the configured schedule. */
export function timerUnits(spec: TimerSpec, s: Schedule) {
	if (s.schedule === "manual")
		throw new Error(`${spec.setting} is manual; set it to daily, weekly or monthly first`);
	const time = `${s.scheduleTime}:00`;
	const calendar = {
		daily: `*-*-* ${time}`,
		weekly: `${s.scheduleDay[0].toUpperCase()}${s.scheduleDay.slice(1)} *-*-* ${time}`,
		monthly: `*-*-${String(s.scheduleDayOfMonth).padStart(2, "0")} ${time}`,
	}[s.schedule];
	const exec = [process.execPath, spec.cli, ...spec.args].map((a) => `"${a}"`).join(" ");
	return {
		service: `[Unit]\nDescription=${spec.what}\n\n[Service]\nType=oneshot\nWorkingDirectory=${spec.workingDirectory}\nEnvironment="PI_CODING_AGENT_DIR=${getAgentDir()}"\nExecStart=${exec}\n`,
		timer: `[Unit]\nDescription=Run ${spec.job} ${s.schedule}\n\n[Timer]\nOnCalendar=${calendar}\nPersistent=true\n\n[Install]\nWantedBy=timers.target\n`,
	};
}

// Piped, not inherited: this also runs inside pi's terminal UI. A failure's message carries stderr.
const ctl = (...args: string[]) =>
	execFileSync("systemctl", ["--user", ...args], { stdio: ["ignore", "pipe", "pipe"] });

export const timerInstalled = (name: string) => existsSync(join(dir(), `${name}.timer`));

export function installTimer(spec: TimerSpec, s: Schedule) {
	const units = timerUnits(spec, s);
	mkdirSync(dir(), { recursive: true });
	writeFileSync(join(dir(), `${spec.name}.service`), units.service);
	writeFileSync(join(dir(), `${spec.name}.timer`), units.timer);
	ctl("daemon-reload");
	ctl("enable", "--now", `${spec.name}.timer`);
}

export function removeTimer(name: string) {
	ctl("disable", "--now", `${name}.timer`);
	for (const ext of ["service", "timer"]) rmSync(join(dir(), `${name}.${ext}`), { force: true });
	ctl("daemon-reload");
}
