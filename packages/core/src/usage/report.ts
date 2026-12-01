import type { DatabaseSync } from "node:sqlite";

interface Row {
	[k: string]: string | number | null;
}

const pct = (xs: number[], p: number) => {
	if (!xs.length) return 0;
	const s = [...xs].sort((a, b) => a - b);
	return s[Math.min(s.length - 1, Math.floor(p * s.length))];
};

/** Skills a `skill_search` offered versus the ones loaded later in the same session. */
export function skillFunnel(db: DatabaseSync, since: number) {
	const searches = db
		.prepare(
			"SELECT session_id, ts, detail FROM events WHERE kind='search' AND name='skill_search' AND ts >= ?",
		)
		.all(since) as Row[];
	const loads = db
		.prepare("SELECT session_id, ts, name FROM events WHERE kind='skill' AND ts >= ?")
		.all(since) as Row[];
	const stats = new Map<string, { offered: number; loaded: number }>();
	let empty = 0;
	for (const s of searches) {
		const offered: string[] = JSON.parse((s.detail as string) ?? "{}").offered ?? [];
		if (!offered.length) empty++;
		for (const name of new Set(offered)) {
			const e = stats.get(name) ?? { offered: 0, loaded: 0 };
			e.offered++;
			if (loads.some((l) => l.session_id === s.session_id && l.name === name && l.ts! >= s.ts!))
				e.loaded++;
			stats.set(name, e);
		}
	}
	return { searches: searches.length, empty, stats };
}

/** Plain-text usage report for the last `days` days. */
export function report(db: DatabaseSync, days: number, now = Date.now()): string {
	const since = now - days * 86_400_000;
	const out: string[] = [`Usage, last ${days} days`];
	for (const kind of ["tool", "skill", "agent", "workflow", "command"] as const) {
		const rows = db
			.prepare(
				`SELECT c.name, COUNT(e.id) n, COALESCE(SUM(e.ok = 0), 0) errs
				 FROM catalog c LEFT JOIN events e
				   ON e.kind = c.kind AND lower(e.name) = lower(c.name) AND e.ts >= ?
				 WHERE c.kind = ? GROUP BY c.name ORDER BY n DESC, c.name`,
			)
			.all(since, kind) as Row[];
		// Items used but never catalogued (agents have no catalog) still count.
		const extra = db
			.prepare(
				`SELECT name, COUNT(*) n, COALESCE(SUM(ok = 0), 0) errs FROM events
				 WHERE kind = ? AND ts >= ? AND lower(name) NOT IN (SELECT lower(name) FROM catalog WHERE kind = ?)
				 GROUP BY lower(name)`,
			)
			.all(kind, since, kind) as Row[];
		const all = [...rows, ...extra].sort((a, b) => (b.n as number) - (a.n as number));
		if (!all.length) continue;
		const dur = new Map<string, number[]>();
		for (const d of db
			.prepare(
				"SELECT name, duration_ms FROM events WHERE kind = ? AND ts >= ? AND duration_ms IS NOT NULL",
			)
			.all(kind, since) as Row[])
			dur.set((d.name as string).toLowerCase(), [
				...(dur.get((d.name as string).toLowerCase()) ?? []),
				d.duration_ms as number,
			]);
		out.push("", `${kind}s (${all.filter((r) => r.n).length}/${all.length} used)`);
		for (const r of all.filter((r) => r.n)) {
			const ds = dur.get((r.name as string).toLowerCase()) ?? [];
			const t = ds.length ? `  p50 ${pct(ds, 0.5)}ms p95 ${pct(ds, 0.95)}ms` : "";
			out.push(`  ${r.name}  ${r.n}${r.errs ? `  errors ${r.errs}` : ""}${t}`);
		}
		const unused = all.filter((r) => !r.n).map((r) => r.name);
		if (unused.length) out.push(`  never used: ${unused.join(", ")}`);
	}
	const f = skillFunnel(db, since);
	if (f.searches) {
		out.push("", `skill_search: ${f.searches} searches, ${f.empty} with no results`);
		const rows = [...f.stats].sort((a, b) => b[1].offered - a[1].offered);
		for (const [name, s] of rows)
			out.push(`  ${name}  offered ${s.offered}, loaded after ${s.loaded}`);
	}
	return out.join("\n");
}
