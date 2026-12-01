import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getAgentDir } from "@earendil-works/pi-coding-agent";

export type UsageKind =
	| "tool"
	| "skill"
	| "agent"
	| "command"
	| "workflow"
	| "memory"
	| "search"
	| "alias_failover";

export interface UsageEvent {
	kind: UsageKind;
	name: string;
	/** Package or extension that owns the thing used, e.g. `memory`, `mcp:forgejo`. */
	source?: string;
	ok?: boolean;
	durationMs?: number;
	/** Small JSON-able facts (counts, ids, trigger). Never prompts, args or results. */
	detail?: Record<string, unknown>;
}

export interface CatalogItem {
	kind: UsageKind;
	name: string;
	source?: string;
}

const VERSION = 1;

/**
 * Append-only usage log. `events` is what happened; `catalog` is what was available, so "never used"
 * can be computed. Telemetry is a side channel: callers go through `record`, which never throws.
 */
export class UsageDb {
	readonly db: DatabaseSync;

	constructor(path: string) {
		if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
		this.db = new DatabaseSync(path);
		this.db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
		const v = (this.db.prepare("PRAGMA user_version").get() as { user_version: number })
			.user_version;
		if (v < 1) {
			this.db.exec(`
				CREATE TABLE sessions (
					id TEXT PRIMARY KEY, started_at INTEGER NOT NULL, project_root TEXT, model TEXT,
					session_file TEXT
				);
				CREATE TABLE events (
					id INTEGER PRIMARY KEY,
					ts INTEGER NOT NULL,
					session_id TEXT,
					project_root TEXT,
					kind TEXT NOT NULL CHECK (kind IN
						('tool','skill','agent','command','workflow','memory','search','alias_failover')),
					name TEXT NOT NULL,
					source TEXT,
					ok INTEGER,
					duration_ms INTEGER,
					detail TEXT
				);
				CREATE INDEX events_kind_name_ts ON events(kind, name, ts);
				CREATE INDEX events_session ON events(session_id, ts);
				CREATE TABLE catalog (
					kind TEXT NOT NULL, name TEXT NOT NULL, source TEXT,
					first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL,
					PRIMARY KEY (kind, name)
				);
				PRAGMA user_version = ${VERSION};
			`);
		}
	}

	close() {
		this.db.close();
	}

	startSession(
		s: { id: string; projectRoot: string; model?: string; file?: string },
		now = Date.now(),
	) {
		this.db
			.prepare(
				"INSERT OR IGNORE INTO sessions (id, started_at, project_root, model, session_file) VALUES (?, ?, ?, ?, ?)",
			)
			.run(s.id, now, s.projectRoot, s.model ?? null, s.file ?? null);
	}

	add(e: UsageEvent, ctx: { sessionId?: string; projectRoot?: string }, now = Date.now()) {
		this.db
			.prepare(
				`INSERT INTO events (ts, session_id, project_root, kind, name, source, ok, duration_ms, detail)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			)
			.run(
				now,
				ctx.sessionId ?? null,
				ctx.projectRoot ?? null,
				e.kind,
				e.name,
				e.source ?? null,
				e.ok === undefined ? null : e.ok ? 1 : 0,
				e.durationMs === undefined ? null : Math.round(e.durationMs),
				e.detail ? JSON.stringify(e.detail) : null,
			);
	}

	touchCatalog(items: CatalogItem[], now = Date.now()) {
		const st = this.db.prepare(
			`INSERT INTO catalog (kind, name, source, first_seen, last_seen) VALUES (?, ?, ?, ?, ?)
			 ON CONFLICT (kind, name) DO UPDATE SET last_seen = excluded.last_seen,
			   source = COALESCE(excluded.source, catalog.source)`,
		);
		for (const i of items) st.run(i.kind, i.name, i.source ?? null, now, now);
	}

	prune(days: number, now = Date.now()) {
		const cutoff = now - days * 86_400_000;
		this.db.prepare("DELETE FROM events WHERE ts < ?").run(cutoff);
		this.db.prepare("DELETE FROM sessions WHERE started_at < ?").run(cutoff);
	}
}

export const usageDbPath = (agentDir: string = getAgentDir()) =>
	join(agentDir, "rackrot", "usage.sqlite");

/** What a hook has at hand; the session is taken from it, never from shared state. */
export interface UsageCtx {
	cwd: string;
	sessionManager: { getSessionId(): string };
}

type CatalogSource = (cwd: string) => CatalogItem[];

interface Shared {
	db?: UsageDb;
	disabled: boolean;
	sources: Set<CatalogSource>;
	cataloged: Set<string>;
}

const KEY = Symbol.for("@rackrot/pi-core:usage");
const RETENTION_DAYS = 365;

/** Shared through `globalThis` because pi may load each package with its own copy of this module. */
function state(): Shared {
	const g = globalThis as { [KEY]?: Shared };
	return (g[KEY] ??= { disabled: true, sources: new Set(), cataloged: new Set() });
}

/**
 * Opens the shared database (once per process) or marks the log disabled. Subagent sessions run in
 * this process and call it too, so it holds no per-session state.
 */
export function openUsage(opts: { enabled: boolean; path?: string }): UsageDb | undefined {
	const s = state();
	s.disabled = !opts.enabled;
	if (s.disabled) return;
	try {
		if (!s.db) {
			s.db = new UsageDb(opts.path ?? usageDbPath());
			s.db.prune(RETENTION_DAYS);
		}
		return s.db;
	} catch {
		s.disabled = true;
	}
}

export const getUsageDb = (): UsageDb | undefined => (state().disabled ? undefined : state().db);

/**
 * Lets a package list what it makes available (agents, workflows...) without caring whether core has
 * opened the database yet. Core calls every source once per working directory at session start.
 */
export function registerCatalogSource(source: CatalogSource): void {
	state().sources.add(source);
}

/** Writes the catalog sources' items, once per cwd per process. Each source fails on its own. */
export function writeCatalog(db: UsageDb, cwd: string): void {
	const s = state();
	if (s.cataloged.has(cwd)) return;
	s.cataloged.add(cwd);
	for (const src of s.sources) {
		try {
			db.touchCatalog(src(cwd));
		} catch {}
	}
}

/** Records one usage event for the session in `ctx`. Fail-open: telemetry must never break a session. */
export function record(e: UsageEvent, ctx: UsageCtx | undefined): void {
	const s = state();
	if (s.disabled || !s.db || !ctx) return;
	try {
		s.db.add(e, { sessionId: ctx.sessionManager.getSessionId(), projectRoot: ctx.cwd });
	} catch {}
}

export function closeUsage(): void {
	const s = state();
	try {
		s.db?.close();
	} catch {}
	s.db = undefined;
	s.disabled = true;
	s.cataloged.clear();
}
