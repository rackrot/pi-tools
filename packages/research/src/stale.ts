const DAY = 86_400_000;
/** A stored `latest_version` older than this is not used to judge an entry. */
export const CHECK_MAX_AGE_DAYS = 30;

export interface StaleInput {
	researchedAt: string;
	ttlDays: number;
	/** The version researched; null or `unversioned` means only age counts. */
	version: string | null;
	latestVersion: string | null;
	checkedAt: string | null;
}

export interface Staleness {
	stale: boolean;
	/** Why it is stale. */
	reasons: string[];
	/** Worth knowing but not enough to call it stale. */
	notes: string[];
}

interface Parsed {
	n: [number, number, number];
}

/** Leading numeric `x.y.z` after an optional `v`; a prerelease suffix is ignored. */
function parse(v: string): Parsed | undefined {
	const m = /^[vV]?(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(v.trim());
	return m ? { n: [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)] } : undefined;
}

/** True when `a` and `b` differ enough to invalidate research: major, minor for 0.x, patch for 0.0.x. */
function breaks(a: string, b: string): boolean {
	const x = parse(a);
	const y = parse(b);
	if (!x || !y) return a.trim() !== b.trim();
	const [m1, n1, p1] = x.n;
	const [m2, n2, p2] = y.n;
	if (m1 !== m2) return true;
	if (m1 > 0) return false;
	if (n1 !== n2) return true;
	return n1 === 0 && p1 !== p2;
}

const newer = (a: string, b: string) => {
	const x = parse(a);
	const y = parse(b);
	if (!x || !y) return false;
	for (let i = 0; i < 3; i++) if (x.n[i] !== y.n[i]) return y.n[i] > x.n[i];
	return false;
};

const days = (from: string, now: Date) => Math.floor((now.getTime() - Date.parse(from)) / DAY);

/**
 * Whether an entry may be out of date. Age always counts. A version counts when the entry has one:
 * against `asked`, the version the caller is on, and against the stored `latestVersion`, which a
 * check run recorded and which only counts while it is recent.
 */
export function staleness(e: StaleInput, now: Date, asked?: string): Staleness {
	const reasons: string[] = [];
	const notes: string[] = [];
	const age = days(e.researchedAt, now);
	if (age > e.ttlDays) reasons.push(`age: ${age}d old, ttl ${e.ttlDays}d`);

	const v = e.version && e.version !== "unversioned" ? e.version : undefined;
	if (v && asked && breaks(v, asked)) reasons.push(`version: researched ${v}, you are on ${asked}`);
	if (v && e.latestVersion && e.checkedAt) {
		const checked = days(e.checkedAt, now);
		if (checked > CHECK_MAX_AGE_DAYS)
			notes.push(`latest version unknown, last checked ${checked}d ago`);
		else if (newer(v, e.latestVersion) && breaks(v, e.latestVersion))
			reasons.push(`version: researched ${v}, latest ${e.latestVersion} (checked ${checked}d ago)`);
		else if (newer(v, e.latestVersion))
			notes.push(`newer minor/patch exists: ${e.latestVersion} (researched ${v})`);
	}
	return { stale: reasons.length > 0, reasons, notes };
}
