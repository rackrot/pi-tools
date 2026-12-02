import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSchedule } from "@rackrot/pi-core/timer";
import { loadConfig } from "../src/config.ts";
import { timerUnits } from "../src/timer.ts";

const cfg = (wiki: Record<string, unknown>) => {
	const base = loadConfig("/nonexistent", "/nonexistent");
	return { ...base, ...parseSchedule([wiki]), root: "/vault" };
};
const calendar = (c: ReturnType<typeof cfg>) => timerUnits(c).timer.match(/OnCalendar=(.*)/)?.[1];

test("timer units run pi-wiki drain on the configured calendar", () => {
	assert.equal(calendar(cfg({ schedule: "daily", scheduleTime: "04:30" })), "*-*-* 04:30:00");
	assert.equal(calendar(cfg({ schedule: "weekly", scheduleDay: "fri" })), "Fri *-*-* 03:00:00");
	// A day of month above 28 is invalid, so the default applies.
	assert.equal(calendar(cfg({ schedule: "monthly", scheduleDayOfMonth: 31 })), "*-*-01 03:00:00");
	assert.equal(calendar(cfg({ schedule: "monthly", scheduleDayOfMonth: 28 })), "*-*-28 03:00:00");
	const { service } = timerUnits(cfg({ schedule: "daily" }));
	assert.match(service, /pi-wiki\.js" "drain"\n/);
	assert.match(service, /WorkingDirectory=\/vault/);
	assert.throws(() => timerUnits(cfg({})), /wiki\.schedule is manual/);
});
