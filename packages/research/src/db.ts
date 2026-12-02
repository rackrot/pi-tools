import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { nearestIds, toBlob } from "@rackrot/pi-core/retrieval";
import { CONFIDENCE, type EntryInput, type EntryScope, type Source } from "./entry.ts";
import { KINDS, type Kind } from "./subject.ts";

/** Bump with a migration; a database from a newer version is refused, never opened. */
const SCHEMA_VERSION = 1;

export interface Stored {
	id: number;
	kind: Kind;
	subject: string;
	title: string;
	summary: string;
	findings: string;
	question: string;
	sources: Source[];
	tags: string[];
	confidence: (typeof CONFIDENCE)[number];
	researchedAt: string;
	ttlDays: number;
	version: string | null;
	latestVersion: string | null;
	checkedAt: string | null;
	checkError: string | null;
	scope: EntryScope;
	projectRoot: string;
}

/** Where a session looks: global entries plus those of one project. */
export interface Scope {
	projectRoot: string;
}

export interface UpsertResult {
	id: number;
	created: boolean;
	/** What was replaced, so the caller can say so. */
	previous?: { version: string | null; summary: string; researchedAt: string };
}

const list = (xs: readonly string[]) => xs.map((x) => `'${x}'`).join(", ");
/** Global entries have project_root '' so the unique key holds for them (NULLs are all distinct). */
const VISIBLE = "(e.scope = 'global' OR e.project_root = ?)";
const KIND = "(? IS NULL OR e.kind = ?)";

const hash = (e: EntryInput) =>
	createHash("sha256")
		.update(
			JSON.stringify([
				e.kind,
				e.subject,
				e.title,
				e.summary,
				e.findings,
				e.sources.map((s) => s.url),
				e.version,
				e.tags,
			]),
		)
		.digest("hex");

/**
 * Research entries with an FTS5 index and embeddings. This is the only copy of the data, unlike the
 * skill and memory indexes, which are rebuilt from files, so it migrates by `user_version` and
 * refuses a newer file.
 */
export class ResearchDb {
	readonly #db: DatabaseSync;

	constructor(path: string) {
		if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
		this.#db = new DatabaseSync(path);
		this.#db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
		this.#migrate();
	}

	#migrate() {
		const db = this.#db;
		db.exec("BEGIN IMMEDIATE");
		try {
			const { user_version: v } = db.prepare("PRAGMA user_version").get() as {
				user_version: number;
			};
			if (v > SCHEMA_VERSION)
				throw new Error(
					`research.sqlite is schema ${v}, newer than this package understands (${SCHEMA_VERSION}); update @rackrot/pi-research`,
				);
			if (v < 1) {
				db.exec(`
					CREATE TABLE entries (
						id INTEGER PRIMARY KEY,
						kind TEXT NOT NULL CHECK (kind IN (${list(KINDS)})),
						subject TEXT NOT NULL,
						title TEXT NOT NULL,
						summary TEXT NOT NULL,
						findings TEXT NOT NULL,
						question TEXT NOT NULL DEFAULT '',
						sources TEXT NOT NULL,
						tags TEXT NOT NULL DEFAULT '',
						confidence TEXT NOT NULL CHECK (confidence IN (${list(CONFIDENCE)})),
						researched_at TEXT NOT NULL,
						ttl_days INTEGER NOT NULL,
						version TEXT,
						latest_version TEXT,
						checked_at TEXT,
						check_error TEXT,
						scope TEXT NOT NULL CHECK (scope IN ('global', 'project')),
						project_root TEXT NOT NULL DEFAULT '',
						content_hash TEXT NOT NULL,
						embedding BLOB,
						embed_model TEXT,
						UNIQUE (scope, project_root, kind, subject)
					);
					CREATE INDEX entries_scope ON entries (scope, project_root);
					CREATE VIRTUAL TABLE entries_fts USING fts5(
						title, subject, tags, summary, findings, tokenize = 'porter unicode61'
					);
				`);
			}
			db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
			db.exec("COMMIT");
		} catch (e) {
			db.exec("ROLLBACK");
			throw e;
		}
	}

	close() {
		this.#db.close();
	}

	/**
	 * Inserts an entry, or replaces the one with the same scope, project, kind and subject. The
	 * embedding is cleared unless the content is unchanged.
	 */
	upsert(e: EntryInput, projectRoot: string): UpsertResult {
		const db = this.#db;
		const root = e.scope === "project" ? projectRoot : "";
		const h = hash(e);
		const tags = e.tags.join(" ");
		db.exec("BEGIN IMMEDIATE");
		try {
			const old = db
				.prepare(
					"SELECT id, version, summary, researched_at, content_hash FROM entries WHERE scope = ? AND project_root = ? AND kind = ? AND subject = ?",
				)
				.get(e.scope, root, e.kind, e.subject) as
				| {
						id: number;
						version: string | null;
						summary: string;
						researched_at: string;
						content_hash: string;
				  }
				| undefined;
			const vals = [
				e.title,
				e.summary,
				e.findings,
				e.question,
				JSON.stringify(e.sources),
				tags,
				e.confidence,
				e.researchedAt,
				e.ttlDays,
				e.version,
				h,
			];
			let id: number;
			if (old) {
				id = old.id;
				db.prepare(
					`UPDATE entries SET title = ?, summary = ?, findings = ?, question = ?, sources = ?, tags = ?,
						confidence = ?, researched_at = ?, ttl_days = ?, version = ?, content_hash = ?,
						latest_version = NULL, checked_at = NULL, check_error = NULL,
						embedding = CASE WHEN content_hash = ? THEN embedding ELSE NULL END,
						embed_model = CASE WHEN content_hash = ? THEN embed_model ELSE NULL END
					 WHERE id = ?`,
				).run(...vals, h, h, id);
				db.prepare("DELETE FROM entries_fts WHERE rowid = ?").run(id);
			} else {
				({ id } = db
					.prepare(
						`INSERT INTO entries (kind, subject, scope, project_root, title, summary, findings, question,
							sources, tags, confidence, researched_at, ttl_days, version, content_hash)
						 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
					)
					.get(e.kind, e.subject, e.scope, root, ...vals) as { id: number });
			}
			db.prepare(
				"INSERT INTO entries_fts (rowid, title, subject, tags, summary, findings) VALUES (?, ?, ?, ?, ?, ?)",
			).run(id, e.title, e.subject, tags, e.summary, e.findings);
			db.exec("COMMIT");
			return {
				id,
				created: !old,
				previous: old && {
					version: old.version,
					summary: old.summary,
					researchedAt: old.researched_at,
				},
			};
		} catch (err) {
			db.exec("ROLLBACK");
			throw err;
		}
	}

	get(id: number): Stored | undefined {
		return this.#rows("SELECT * FROM entries e WHERE id = ?", [id])[0];
	}

	/** The entry for a subject visible from `scope`; the project's own wins over the global one. */
	bySubject(scope: Scope, subject: string, kind?: Kind): Stored | undefined {
		return this.#rows(
			`SELECT * FROM entries e WHERE subject = ? AND ${VISIBLE} AND ${KIND}
			 ORDER BY e.scope = 'project' DESC LIMIT 1`,
			[subject, scope.projectRoot, kind ?? null, kind ?? null],
		)[0];
	}

	/** Every entry visible from `scope`, newest research first. */
	list(scope: Scope): Stored[] {
		return this.#rows(`SELECT * FROM entries e WHERE ${VISIBLE} ORDER BY e.researched_at DESC`, [
			scope.projectRoot,
		]);
	}

	remove(id: number): boolean {
		this.#db.prepare("DELETE FROM entries_fts WHERE rowid = ?").run(id);
		return Number(this.#db.prepare("DELETE FROM entries WHERE id = ?").run(id).changes) > 0;
	}

	/** Entries with a registry version to compare, for the check run: those visible from `scope`, or every one without it. */
	versioned(scope?: Scope): Stored[] {
		return this.#rows(
			`SELECT * FROM entries e WHERE ${scope ? VISIBLE : "1"} AND e.kind IN ('package', 'framework')
			 AND e.version IS NOT NULL AND e.version != 'unversioned'`,
			scope ? [scope.projectRoot] : [],
		);
	}

	/** Records what a check run found; `latest` null with an `error` keeps the previous latest version. */
	setCheck(id: number, checkedAt: string, latest: string | null, error: string | null) {
		this.#db
			.prepare(
				"UPDATE entries SET latest_version = COALESCE(?, latest_version), checked_at = ?, check_error = ? WHERE id = ?",
			)
			.run(latest, checkedAt, error, id);
	}

	/** Entries visible from `scope` whose embedding is missing or from another model. */
	pendingEmbeddings(scope: Scope, model: string): Stored[] {
		return this.#rows(
			`SELECT * FROM entries e WHERE ${VISIBLE} AND (e.embedding IS NULL OR e.embed_model IS NOT ?)`,
			[scope.projectRoot, model],
		);
	}

	setEmbedding(id: number, model: string, vector: number[]) {
		this.#db
			.prepare("UPDATE entries SET embedding = ?, embed_model = ? WHERE id = ?")
			.run(toBlob(vector), model, id);
	}

	/** FTS5 BM25 over title, subject, tags, summary and findings, best first. `match` is an already-quoted FTS query. */
	bm25(scope: Scope, match: string, limit: number, kind?: Kind): Stored[] {
		if (!match) return [];
		return this.#rows(
			`SELECT e.* FROM entries_fts f JOIN entries e ON e.id = f.rowid
			 WHERE entries_fts MATCH ? AND ${VISIBLE} AND ${KIND}
			 ORDER BY bm25(entries_fts, 10.0, 10.0, 5.0, 3.0, 1.0) LIMIT ?`,
			[match, scope.projectRoot, kind ?? null, kind ?? null, limit],
		);
	}

	/** Cosine similarity of the (normalised) query vector against stored embeddings of one model, best first. */
	nearest(scope: Scope, model: string, query: number[], limit: number, kind?: Kind): Stored[] {
		const rows = this.#db
			.prepare(
				`SELECT e.id, e.embedding FROM entries e WHERE ${VISIBLE} AND ${KIND} AND e.embed_model = ?`,
			)
			.all(scope.projectRoot, kind ?? null, kind ?? null, model) as {
			id: number;
			embedding: Uint8Array;
		}[];
		return nearestIds(rows, query, limit).flatMap((id) =>
			this.#rows("SELECT * FROM entries e WHERE id = ?", [id]),
		);
	}

	#rows(sql: string, params: (string | number | null)[]): Stored[] {
		return (this.#db.prepare(sql).all(...params) as Record<string, unknown>[]).map((r) => ({
			id: r.id as number,
			kind: r.kind as Kind,
			subject: r.subject as string,
			title: r.title as string,
			summary: r.summary as string,
			findings: r.findings as string,
			question: r.question as string,
			sources: JSON.parse(r.sources as string) as Source[],
			tags: (r.tags as string).split(" ").filter(Boolean),
			confidence: r.confidence as Stored["confidence"],
			researchedAt: r.researched_at as string,
			ttlDays: r.ttl_days as number,
			version: r.version as string | null,
			latestVersion: r.latest_version as string | null,
			checkedAt: r.checked_at as string | null,
			checkError: r.check_error as string | null,
			scope: r.scope as EntryScope,
			projectRoot: r.project_root as string,
		}));
	}
}
