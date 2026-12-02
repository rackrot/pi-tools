import type { ResearchDb, Scope, Stored } from "./db.ts";
import type { Registry } from "./registry.ts";
import { staleness } from "./stale.ts";

const DAY = 86_400_000;
const BATCH = 20;

export interface CheckSummary {
	checked: number;
	/** Entries left alone because their last check failed less than a day ago. */
	skipped: number;
	/** Entries whose research is out of date against the latest version. */
	behind: { subject: string; researched: string; latest: string }[];
	errors: { subject: string; error: string }[];
}

/**
 * Records the latest registry version of every versioned entry (those visible from `scope`, or all
 * of them). It never touches `researched_at` or `version`, so a check cannot make research look
 * fresh. A failure is kept on the row and not retried for a day.
 */
export async function runCheck(
	db: ResearchDb,
	registry: Registry,
	scope?: Scope,
	now = new Date(),
): Promise<CheckSummary> {
	const rows = db.versioned(scope);
	const due = (e: Stored) =>
		!(e.checkError && e.checkedAt && now.getTime() - Date.parse(e.checkedAt) < DAY);
	const todo = rows.filter(due);
	const summary: CheckSummary = {
		checked: todo.length,
		skipped: rows.length - todo.length,
		behind: [],
		errors: [],
	};
	const subjects = [...new Set(todo.map((e) => e.subject))];
	const results = new Map<
		string,
		Awaited<ReturnType<Registry["latest"]>> extends Map<string, infer R> ? R : never
	>();
	for (let i = 0; i < subjects.length; i += BATCH)
		for (const [s, r] of await registry.latest(subjects.slice(i, i + BATCH))) results.set(s, r);

	const stamp = now.toISOString();
	for (const e of todo) {
		const r = results.get(e.subject);
		if (r && "version" in r) {
			db.setCheck(e.id, stamp, r.version, null);
			const fresh = db.get(e.id);
			if (
				fresh?.latestVersion &&
				staleness(fresh, now).reasons.some((x) => x.includes(`latest ${r.version}`))
			)
				summary.behind.push({ subject: e.subject, researched: e.version ?? "", latest: r.version });
		} else {
			const error = r && "error" in r ? r.error : "no result";
			db.setCheck(e.id, stamp, null, error);
			summary.errors.push({ subject: e.subject, error });
		}
	}
	return summary;
}

export function formatCheck(s: CheckSummary): string {
	return [
		`checked ${s.checked} versioned ${s.checked === 1 ? "entry" : "entries"}${s.skipped ? `, skipped ${s.skipped} that failed recently` : ""}`,
		...s.behind.map((b) => `behind: ${b.subject} researched ${b.researched}, latest ${b.latest}`),
		...s.errors.map((e) => `error: ${e.subject}: ${e.error}`),
	].join("\n");
}
