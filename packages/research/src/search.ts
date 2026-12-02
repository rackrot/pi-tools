import { type Embedder, ftsQuery, hybridRank, type Reranker } from "@rackrot/pi-core/retrieval";
import type { ResearchDb, Scope, Stored } from "./db.ts";
import { type Staleness, staleness } from "./stale.ts";
import { type Kind, normalizeSubject } from "./subject.ts";

/** Candidates taken from each of BM25 and vector search before fusion. */
const POOL = 50;
const BODY_CHARS = 1500;

/** Text that represents an entry to the embedder and reranker. */
export const researchText = (e: Stored) =>
	`${e.title} (${e.subject})\n${e.summary}\n${e.findings.slice(0, BODY_CHARS)}`;

export interface Pipeline {
	db: ResearchDb;
	embedder?: Embedder;
	reranker?: Reranker;
}

export interface Hit extends Stored {
	staleness: Staleness;
	/** A project entry hid a global one for the same subject. */
	shadows: boolean;
}

export interface SearchOptions {
	limit: number;
	kind?: Kind;
	/** The version the caller is on, by subject, e.g. `{ "npm:zod": "4.1.0" }`. */
	versions?: Record<string, string>;
	now?: Date;
}

/** Keys of a caller's version map in canonical form; entries with an invalid subject are ignored. */
function canonical(versions: Record<string, string> = {}): Map<string, string> {
	const out = new Map<string, string>();
	for (const [k, v] of Object.entries(versions)) {
		try {
			if (typeof v === "string" && v) out.set(normalizeSubject(k), v);
		} catch {}
	}
	return out;
}

/**
 * BM25 and vector search over research, fused and reranked. A failing stage is skipped and named in
 * `errors`. Each hit carries its staleness; stale entries keep their rank. A project entry hides the
 * global one for the same subject.
 */
export async function searchResearch(
	p: Pipeline,
	scope: Scope,
	query: string,
	o: SearchOptions,
): Promise<{ hits: Hit[]; errors: string[] }> {
	const { items, errors } = await hybridRank<Stored>({
		query,
		bm25: () => p.db.bm25(scope, ftsQuery(query), POOL, o.kind),
		nearest: (v) => p.db.nearest(scope, p.embedder?.id ?? "", v, POOL, o.kind),
		embedder: p.embedder,
		reranker: p.reranker,
		text: researchText,
		tieBreak: (a, b) => a.subject.localeCompare(b.subject),
	});

	const keys = (scopeName: string) =>
		new Set(items.filter((e) => e.scope === scopeName).map((e) => `${e.kind}\0${e.subject}`));
	const projectKeys = keys("project");
	const globalKeys = keys("global");
	const asked = canonical(o.versions);
	const now = o.now ?? new Date();
	const hits: Hit[] = [];
	for (const e of items) {
		const key = `${e.kind}\0${e.subject}`;
		if (e.scope === "global" && projectKeys.has(key)) continue;
		hits.push({
			...e,
			staleness: staleness(e, now, asked.get(e.subject)),
			shadows: e.scope === "project" && globalKeys.has(key),
		});
		if (hits.length === o.limit) break;
	}
	return { hits, errors };
}
