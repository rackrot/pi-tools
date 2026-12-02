import assert from "node:assert/strict";
import { test } from "node:test";
import { runCheck } from "../src/check.ts";
import { ResearchDb } from "../src/db.ts";
import { parseEntry } from "../src/entry.ts";
import type { Registry } from "../src/registry.ts";
import { staleness } from "../src/stale.ts";

const NOW = new Date("2026-12-01T00:00:00Z");
const entry = (subject: string, version: string) =>
	parseEntry(
		{
			kind: subject.startsWith("gh:") ? "framework" : "package",
			subject,
			title: subject,
			summary: "s",
			findings: "f",
			sources: [{ url: "https://x.example" }],
			version,
		},
		new Date("2026-11-20T00:00:00Z"),
	);

test("a check stores the latest version without touching when or at what version research was done, and a failure is not retried for a day", async () => {
	const db = new ResearchDb(":memory:");
	const scope = { projectRoot: "/p" };
	const zod = db.upsert(entry("npm:zod", "3.22.4"), "/p").id;
	const gh = db.upsert(entry("gh:o/r", "1.0.0"), "/p").id;
	const asked: string[][] = [];
	const registry = {
		latest: async (subjects: string[]) => {
			asked.push(subjects);
			return new Map(
				subjects.map(
					(s) =>
						[s, s === "npm:zod" ? { version: "4.6.7" } : { error: "no releases or tags" }] as const,
				),
			);
		},
	} as unknown as Registry;

	const first = await runCheck(db, registry, scope, NOW);
	assert.deepEqual(first.behind, [{ subject: "npm:zod", researched: "3.22.4", latest: "4.6.7" }]);
	assert.deepEqual(first.errors, [{ subject: "gh:o/r", error: "no releases or tags" }]);

	const row = db.get(zod);
	assert.equal(row?.latestVersion, "4.6.7");
	assert.equal(row?.version, "3.22.4");
	assert.equal(row?.researchedAt, "2026-11-20T00:00:00.000Z");
	assert.match(staleness(row as never, NOW).reasons[0], /latest 4\.6\.7/);
	assert.equal(db.get(gh)?.checkError, "no releases or tags");

	// Within a day only the entry that did not fail is asked again.
	const second = await runCheck(db, registry, scope, new Date(NOW.getTime() + 3_600_000));
	assert.deepEqual(asked[1], ["npm:zod"]);
	assert.equal(second.skipped, 1);
});
