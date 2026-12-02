import { existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { writeAtomic } from "@rackrot/pi-core/atomic";
import { createDecider, type Decider } from "@rackrot/pi-core/decision";
import {
	findSecret,
	hashText,
	parseNote,
	serializeNote,
	setField,
} from "@rackrot/pi-core/frontmatter";
import { isReservedName } from "@rackrot/pi-core/fs";
import {
	createEmbedder,
	createReranker,
	type Embedder,
	ftsQuery,
	type Reranker,
} from "@rackrot/pi-core/retrieval";
import { record, type UsageCtx } from "@rackrot/pi-core/usage";
import { Type } from "typebox";
import { checkWrite, filterRelevant } from "./decide.ts";
import { GitSync, type SyncOptions } from "./git.ts";
import { embedPending, searchNotes, VaultIndex } from "./index-db.ts";
import {
	DUPLICATE_THRESHOLD,
	handoffState,
	IMPORTANCE_GUIDE,
	LIFECYCLES,
	type Lifecycle,
	linkTo,
	type NoteType,
	normalizeExtraTags,
	normalizeTags,
	noteErrors,
	relPath,
	safeName,
	serializeChecked,
	similarity,
	TYPES,
} from "./note.ts";
import { emptyIndex, refreshFolderIndexes, refreshIndex } from "./overview.ts";
import { recordUse } from "./usage.ts";
import {
	agentRel,
	archiveRel,
	type ConfiguredConfig,
	isSharedTier,
	nearest,
	type ProjectInfo,
	projectRel,
	resolveInVault,
	resolveProject,
	type Tier,
	tierDir,
	titleIndex,
} from "./vault.ts";

export type Scope = Tier;
export type SearchScope = Scope | "vault" | "all";

/** Everything a session needs: config, the vault index, git sync and the stale-write ledger. */
export interface Memory {
	cfg: ConfiguredConfig;
	project: ProjectInfo;
	index: VaultIndex;
	sync: GitSync;
	/** Content hash of each note as this session last read or wrote it. */
	hashes: Map<string, string>;
	/** Background capture state: finished agent runs since the last run, how far the transcript was read. */
	capture: { turns: number; cursor?: string; running?: Promise<unknown> };
	embedder?: Embedder;
	reranker?: Reranker;
	decider?: Decider;
	/** The injected section, built once and kept until `resetInjection`: see inject.ts. */
	injection?: string;
	/** Vault-relative paths of notes in the injected section; a candidate list for capture's `used`. */
	injected?: string[];
	/** The pi session id; recorded on notes this session writes so they link to its digest. */
	sessionId?: string;
	embedError?: string;
	embedding?: Promise<void>;
}

/** @receptron/laya is an optional peer; the specifier is a variable so it is not resolved up front. */
const layaSpec = "@receptron/laya";
/** The ONNX runtime is this package's dependency, not pi-core's; it is imported on first use. */
const loadTransformers = () => import("@huggingface/transformers");

export async function createMemory(
	cfg: ConfiguredConfig,
	cwd: string,
	opts: { agentDir: string; notify: SyncOptions["notify"] },
): Promise<Memory> {
	let self: Memory | undefined;
	const m: Memory = {
		cfg,
		project: await resolveProject(cfg, cwd),
		index: new VaultIndex(join(opts.agentDir, "rackrot", "memory", "index.db"), cfg.root),
		sync: await GitSync.open(cfg.root, {
			notify: opts.notify,
			commitIntervalMinutes: cfg.commitIntervalMinutes,
			push: cfg.push === "session",
			// Under the git lock: another session's writes are on disk now, so the committed index is current.
			beforeCommit: () => {
				try {
					if (self) refreshIndex(self, false);
				} catch {} // a stale index must not disable git sync
			},
		}),
		hashes: new Map(),
		capture: { turns: 0 },
		embedder: createEmbedder(cfg.embedding, loadTransformers),
		reranker: cfg.reranker && createReranker(cfg.reranker, loadTransformers),
		decider: createDecider(cfg.decision, {
			typesafe: () => import("@typesafe-ai/sdk") as never,
			laya: () => import(layaSpec),
		}),
	};
	self = m;
	return m;
}

/** Embeds new or changed notes in the background; search is BM25-only for them until done. */
export function kickEmbeddings(m: Memory) {
	if (!m.embedder || m.embedding) return;
	const embedder = m.embedder;
	m.embedError = undefined;
	m.embedding = embedPending(m.index, embedder)
		.catch((e) => {
			m.embedError = (e as Error).message;
		})
		.finally(() => {
			m.embedding = undefined;
		});
}

const isArchived = (m: Memory, path: string) => path.startsWith(`${archiveRel(m.cfg)}/`);

function accepts(m: Memory, scope: SearchScope): (path: string) => boolean {
	const dir = (tier: Tier) => `${tierDir(m.cfg, tier, m.project.slug)}/`;
	const inScope = (p: string) =>
		scope === "all" ||
		(scope === "project" && p.startsWith(dir("project"))) ||
		(scope === "user" && p.startsWith(dir("user"))) ||
		(scope === "global" &&
			(p.startsWith(dir("global")) || (isSharedTier(m.cfg, p) && !p.startsWith(dir("user"))))) ||
		(scope === "vault" && !p.startsWith(`${agentRel(m.cfg)}/`));
	return (p) => !isArchived(m, p) && inScope(p);
}

const SUPERSEDED_NOTE = (n: { supersededBy?: string }) =>
	n.supersededBy ? ` [superseded by ${n.supersededBy}]` : "";

function snippet(body: string, query: string): string {
	const text = body.replace(/\s+/g, " ");
	const lower = text.toLowerCase();
	const at = query
		.toLowerCase()
		.split(/[^\p{L}\p{N}]+/u)
		.map((w) => (w.length > 2 ? lower.indexOf(w) : -1))
		.find((i) => i >= 0);
	const start = Math.max(0, (at ?? 0) - 60);
	return `${start ? "..." : ""}${text.slice(start, start + 220)}`;
}

export async function memorySearch(
	m: Memory,
	p: { query: string; scope?: SearchScope; limit?: number },
	usage?: UsageCtx,
): Promise<string> {
	m.index.sync();
	const { notes, errors } = await searchNotes(
		m,
		p.query,
		accepts(m, p.scope ?? "all"),
		p.limit ?? 8,
	);
	if (m.embedError) errors.push(`embedding index: ${m.embedError}`);
	record(
		{
			kind: "search",
			name: "memory_search",
			source: "memory",
			detail: { candidates: notes.length, scope: p.scope ?? "all" },
		},
		usage,
	);
	let shown = notes;
	if (m.decider) {
		const r = await filterRelevant(m, m.decider, p.query, notes);
		shown = r.notes;
		if (r.error) errors.push(r.error);
		else if (!shown.length && notes.length)
			return `No relevant notes: the decision model judged all ${notes.length} candidates unrelated to "${p.query}". Memory likely does not cover this; check the code or ask.`;
	}
	recordUse(
		m,
		"search",
		shown.map((n) => n.path),
	);
	const body = shown.length
		? shown
				.map((n) => `- ${n.title} (${n.path})${SUPERSEDED_NOTE(n)}\n  ${snippet(n.body, p.query)}`)
				.join("\n")
		: `No notes match "${p.query}".`;
	return errors.length
		? `${body}\n\nSearch fell back to partial results:\n${errors.map((e) => `- ${e}`).join("\n")}`
		: body;
}

const MAX_READ = 50_000;

export function memoryRead(m: Memory, path: string): string {
	const { abs, rel } = resolveInVault(
		m.cfg,
		/\.[A-Za-z0-9]+$/.test(path) ? path : `${path}.md`,
		false,
	);
	if (!existsSync(abs)) throw new Error(`No note at ${rel}`);
	const text = readFileSync(abs, "utf8");
	m.hashes.set(rel, hashText(text));
	recordUse(m, "read", [rel]);
	return text.length > MAX_READ
		? `${text.slice(0, MAX_READ)}\n\n[truncated at ${MAX_READ} characters]`
		: text;
}

export const SUBFOLDER: Partial<Record<NoteType, string>> = {
	decision: "Decisions",
	log: "Log",
	handoff: "Handoffs",
};

export interface WriteParams {
	title: string;
	type: NoteType;
	body: string;
	scope: Scope;
	pin?: boolean;
	status?: "open" | "done";
	links?: string[];
	/** Vault-relative paths of agent notes this one replaces; each is marked superseded. */
	supersedes?: string[];
	/** Frontmatter `source`; default "agent". */
	source?: string;
	/** 1-5, see IMPORTANCE_GUIDE; an update without it keeps the note's value. */
	importance?: number;
	/** At most five; normalised to kebab-case. An update without them keeps the note's tags. */
	tags?: string[];
	/** Frontmatter `extra_tags`: free-form search keywords (synonyms, product names). BM25 reads them from the frontmatter. */
	extra_tags?: string[];
	/** Frontmatter `lifecycle`: metadata only; a note without it is active. */
	lifecycle?: Lifecycle;
	/** Frontmatter `topic`: marks a note that combines small notes carrying this tag. */
	topic?: string;
	/** Write to the tier's Inbox/ instead of the type's folder, for review. */
	inbox?: boolean;
}

const label = (m: Memory, scope: Scope) => (scope === "project" ? m.project.slug : scope);

/** Creates the project's Overview.md (recording the remote) the first time project notes are written. */
function ensureOverview(m: Memory) {
	const rel = posix.join(projectRel(m.cfg, m.project.slug), "Overview.md");
	if (existsSync(join(m.cfg.root, rel))) return;
	const now = new Date().toISOString();
	const fm = {
		type: "overview",
		created: now,
		updated: now,
		source: "agent",
		...(m.project.remote && { remote: m.project.remote }),
	};
	mkdirSync(join(m.cfg.root, dirname(rel)), { recursive: true });
	const text = serializeChecked(fm, `# ${m.project.slug}\n\n${emptyIndex()}`);
	try {
		writeAtomic(join(m.cfg.root, rel), text, null);
	} catch {
		return; // another session created it first
	}
	m.hashes.set(rel, hashText(text));
	m.index.indexFile(rel);
	m.sync.mark(rel, m.project.slug);
}

/** The note's file name and vault-relative path. */
export function noteTarget(m: Memory, p: WriteParams) {
	let name = p.type === "overview" ? "Overview" : safeName(p.title);
	if (!name)
		throw new Error("title is empty after removing characters that are not allowed in file names");
	// OKF reserves index.md and log.md for generated files.
	if (isReservedName(name)) name = `${name} (note)`;
	const dir = tierDir(m.cfg, p.scope, m.project.slug);
	return {
		name,
		rel: posix.join(
			dir,
			p.inbox ? "Inbox" : p.scope === "project" ? (SUBFOLDER[p.type] ?? "") : "",
			`${name}.md`,
		),
	};
}

/** Marks an existing agent note as deprecated and replaced by the note at `byRel`; it stays searchable. */
export function markSuperseded(m: Memory, o: { abs: string; rel: string }, byRel: string) {
	const next = setField(
		setField(readFileSync(o.abs, "utf8"), "status", "deprecated"),
		"superseded_by",
		JSON.stringify(relPath(o.rel, byRel)),
	);
	writeAtomic(o.abs, next);
	if (m.hashes.has(o.rel)) m.hashes.set(o.rel, hashText(next));
	m.index.indexFile(o.rel);
	m.sync.mark(
		o.rel,
		o.rel.startsWith(`${projectRel(m.cfg, m.project.slug)}/`) ? m.project.slug : "global",
	);
}

export function memoryWrite(m: Memory, p: WriteParams): string {
	if (p.type === "overview" && p.scope !== "project")
		throw new Error("overview notes belong to the project scope");
	const { rel } = noteTarget(m, p);
	const { abs } = resolveInVault(m.cfg, rel, true);

	const secret = findSecret(`${p.title}\n${p.body}`);
	if (secret)
		throw new Error(
			`Refusing to write: the note looks like it contains a secret (${secret}). Remove it and keep only where it is stored.`,
		);

	const now = new Date().toISOString();
	let fm: Record<string, unknown> = {
		type: p.type,
		created: now,
		updated: now,
		source: p.source ?? "agent",
	};
	let expect: string | null = null;
	let legacy: string[] = [];
	if (existsSync(abs)) {
		const disk = readFileSync(abs, "utf8");
		expect = hashText(disk);
		const seen = m.hashes.get(rel);
		if (seen === undefined)
			throw new Error(
				`${rel} exists but was not read in this session. memory_read it first, then update it.`,
			);
		if (seen !== hashText(disk))
			throw new Error(
				`${rel} changed on disk since you read it (edited by a human?). memory_read it again, then update it.`,
			);
		const old = parseNote(disk).fm;
		legacy = noteErrors(old);
		fm = { ...old, type: p.type, updated: now };
	} else {
		// Other sessions write to the same vault: see their notes before judging a duplicate.
		m.index.sync();
		// A note being replaced is meant to be similar to its replacement.
		const replaced = new Set((p.supersedes ?? []).map((s) => (/\.md$/.test(s) ? s : `${s}.md`)));
		const twin = m.index
			.bm25(
				ftsQuery(`${p.title} ${p.body.slice(0, 200)}`),
				(x) => x.startsWith(`${posix.dirname(rel)}/`) && !isArchived(m, x) && !replaced.has(x),
				5,
			)
			.map((n) => ({ n, s: similarity(`${n.title} ${n.body}`, `${p.title} ${p.body}`) }))
			.filter((x) => x.s >= DUPLICATE_THRESHOLD)
			.sort((a, b) => b.s - a.s)[0];
		if (twin)
			throw new Error(
				`Not created: ${twin.n.path} is a near-duplicate (${Math.round(twin.s * 100)}% similar). memory_read it and update it with memory_write using its title, or make the new note distinct.`,
			);
	}
	const old = (p.supersedes ?? []).map((path) => {
		const r = resolveInVault(m.cfg, /\.md$/.test(path) ? path : `${path}.md`, true);
		if (r.rel === rel || !existsSync(r.abs) || isArchived(m, r.rel))
			throw new Error(
				`Cannot supersede ${r.rel}: it must be another existing, unarchived agent note.`,
			);
		return r;
	});
	if (old.length) fm.supersedes = old.map((o) => relPath(rel, o.rel));
	if (m.sessionId) fm.session = m.sessionId;
	if (p.pin !== undefined) fm.pin = p.pin;
	if (p.importance !== undefined) fm.importance = p.importance;
	if (p.topic) fm.topic = p.topic;
	if (p.tags !== undefined) {
		const tags = normalizeTags(p.tags);
		if (tags.length) fm.tags = tags;
		else delete fm.tags;
	}
	if (p.extra_tags !== undefined) {
		const extra = normalizeExtraTags(p.extra_tags, normalizeTags(fm.tags));
		if (extra.length) fm.extra_tags = extra;
		else delete fm.extra_tags;
	}
	if (p.lifecycle) fm.lifecycle = p.lifecycle;
	const status = p.status ?? (p.type === "handoff" && !handoffState(fm) ? "open" : undefined);
	if (status) {
		fm["x-pi-status"] = status;
		if (fm.status === "open" || fm.status === "done") delete fm.status;
	}

	let body = p.body.trim();
	if (!existsSync(abs)) {
		const first = body.split("\n").find((l) => l.trim() && !/^(#|<!--)/.test(l.trim()));
		if (first) fm.description = first.replace(/\s+/g, " ").trim().slice(0, 160);
	}
	if (p.links?.length) {
		const titles = titleIndex(m.cfg.root);
		const links = p.links.map((l) => {
			const to = nearest(titles.get(l), rel) ?? posix.join(posix.dirname(rel), `${l}.md`);
			return { l, link: linkTo(rel, to, l), path: relPath(rel, to) };
		});
		const missing = links.filter(
			(x) => !body.includes(`[[${x.l}]]`) && !body.includes(`](${x.path})`),
		);
		if (missing.length) body += `\n\nRelated: ${missing.map((x) => x.link).join(" ")}`;
	}

	if (p.scope === "project") ensureOverview(m);
	mkdirSync(dirname(abs), { recursive: true });
	// An existing note keeps the problems it already had (human edits, older layouts); only new ones block the write.
	const errors = noteErrors(fm).filter((e) => !legacy.includes(e));
	if (errors.length)
		throw new Error(
			`Not written: invalid note frontmatter: ${errors.join("; ")}. Fix those fields and call memory_write again.`,
		);
	const text = serializeNote(fm, body);
	try {
		writeAtomic(abs, text, expect);
	} catch (e) {
		const msg = (e as Error).message;
		if (msg.startsWith("exists") || msg.startsWith("changed"))
			throw new Error(`${rel}: ${msg}. memory_read it, then update it.`);
		throw e;
	}
	m.hashes.set(rel, hashText(text));
	m.index.indexFile(rel);
	m.sync.mark(rel, label(m, p.scope));
	for (const o of old) markSuperseded(m, o, rel);
	if (p.scope === "project" || old.length) refreshIndex(m);
	if (p.scope !== "project") refreshFolderIndexes(m, [tierDir(m.cfg, p.scope, m.project.slug)]);
	kickEmbeddings(m);
	return `Wrote ${rel}${old.length ? `; marked superseded: ${old.map((o) => o.rel).join(", ")}` : ""}`;
}

/** Moves the note into the archive and returns where it went. */
export function archiveNote(m: Memory, path: string) {
	const { abs, rel } = resolveInVault(m.cfg, /\.md$/.test(path) ? path : `${path}.md`, true);
	if (!existsSync(abs)) throw new Error(`No note at ${rel}`);
	const from = rel.slice(agentRel(m.cfg).length + 1);
	let dest = posix.join(archiveRel(m.cfg), from);
	if (existsSync(join(m.cfg.root, dest))) dest = dest.replace(/\.md$/, ` ${Date.now()}.md`);
	mkdirSync(join(m.cfg.root, dirname(dest)), { recursive: true });
	renameSync(abs, join(m.cfg.root, dest));
	// When it was archived, for the delete-after-days rule; an older archive falls back to the file's mtime.
	writeAtomic(
		join(m.cfg.root, dest),
		setField(
			readFileSync(join(m.cfg.root, dest), "utf8"),
			"archived",
			JSON.stringify(new Date().toISOString()),
		),
	);
	m.index.remove(rel);
	m.index.indexFile(dest);
	m.hashes.delete(rel);
	const l = rel.startsWith(`${projectRel(m.cfg, m.project.slug)}/`) ? m.project.slug : "global";
	m.sync.mark(rel, l);
	m.sync.mark(dest, l, true);
	if (l === m.project.slug) refreshIndex(m);
	else refreshFolderIndexes(m, [tierDir(m.cfg, "global", ""), tierDir(m.cfg, "user", "")]);
	return { rel, dest };
}

export function memoryArchive(m: Memory, path: string): string {
	const { rel, dest } = archiveNote(m, path);
	return `Archived ${rel} to ${dest}`;
}

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }], details: {} });

export function registerTools(pi: ExtensionAPI, get: (cwd: string) => Promise<Memory>) {
	pi.registerTool({
		name: "memory_search",
		label: "Memory Search",
		description:
			"Search long-term memory notes (project, user, global, human vault). Returns title, path and a snippet.",
		promptSnippet: "Search long-term memory notes",
		parameters: Type.Object({
			query: Type.String({ description: "What you are looking for" }),
			scope: Type.Optional(
				Type.Union(
					[
						Type.Literal("project"),
						Type.Literal("user"),
						Type.Literal("global"),
						Type.Literal("vault"),
						Type.Literal("all"),
					],
					{
						description:
							"project notes, user (preferences), global (tools and environment), vault (human notes) or all (default)",
					},
				),
			),
			limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 25 })),
		}),
		async execute(_id, params, _signal, _update, ctx) {
			return text(await memorySearch(await get(ctx.cwd), params, ctx));
		},
	});
	pi.registerTool({
		name: "memory_read",
		label: "Memory Read",
		description: "Read a memory note by vault-relative path. Required before updating that note.",
		parameters: Type.Object({
			path: Type.String({ description: "Vault-relative path from memory_search" }),
		}),
		async execute(_id, params, _signal, _update, ctx) {
			return text(memoryRead(await get(ctx.cwd), params.path));
		},
	});
	pi.registerTool({
		name: "memory_write",
		label: "Memory Write",
		description:
			"Create or update a memory note (same title and scope updates it; read it first). Refuses near-duplicates and secrets.",
		promptSnippet: "Write or update long-term memory notes",
		parameters: Type.Object({
			title: Type.String({ description: "Note title; becomes the file name" }),
			type: Type.Union(
				TYPES.map((t) => Type.Literal(t)),
				{ description: "Kind of note" },
			),
			body: Type.String({
				description:
					"Markdown body; link related notes with relative markdown links like [Title](../decisions/Title.md), spaces as %20",
			}),
			scope: Type.Union([Type.Literal("project"), Type.Literal("user"), Type.Literal("global")], {
				description:
					"project: this repo; user: the user's preferences; global: tools and environment facts",
			}),
			pin: Type.Optional(Type.Boolean({ description: "Inject into every session" })),
			status: Type.Optional(
				Type.Union([Type.Literal("open"), Type.Literal("done")], { description: "For handoffs" }),
			),
			importance: Type.Optional(
				Type.Integer({ minimum: 1, maximum: 5, description: IMPORTANCE_GUIDE }),
			),
			tags: Type.Optional(
				Type.Array(Type.String(), {
					description: "Up to 5 short kebab-case topic tags; reuse tags already in the vault",
				}),
			),
			extra_tags: Type.Optional(
				Type.Array(Type.String(), {
					description:
						"Up to 10 extra search keywords (synonyms, library or product names, abbreviations) that are not tags; they make the note easier to find",
				}),
			),
			lifecycle: Type.Optional(
				Type.Union(
					LIFECYCLES.map((l) => Type.Literal(l)),
					{ description: "draft, active (default), deprecated or archived; metadata only" },
				),
			),
			links: Type.Optional(Type.Array(Type.String(), { description: "Titles of related notes" })),
			supersedes: Type.Optional(
				Type.Array(Type.String(), {
					description:
						"Vault-relative paths of agent notes this one replaces (e.g. an outdated decision); they are kept as history but ranked lower and not injected",
				}),
			),
		}),
		async execute(_id, params, _signal, _update, ctx) {
			const m = await get(ctx.cwd);
			const p = params as WriteParams;
			const check = m.decider
				? await checkWrite(m, m.decider, noteTarget(m, p).rel, p)
				: { advice: [] };
			if (check.blocked) return text(check.blocked);
			return text([memoryWrite(m, p), ...check.advice].join("\n\n"));
		},
	});
	pi.registerTool({
		name: "memory_archive",
		label: "Memory Archive",
		description: "Move an agent note to the archive (notes are never deleted).",
		parameters: Type.Object({
			path: Type.String({ description: "Vault-relative path under the agent folder" }),
		}),
		async execute(_id, params, _signal, _update, ctx) {
			return text(memoryArchive(await get(ctx.cwd), params.path));
		},
	});
	pi.registerTool({
		name: "memory_sync",
		label: "Memory Sync",
		description: "Commit written notes, pull --rebase and push the vault now.",
		parameters: Type.Object({}),
		async execute(_id, _params, _signal, _update, ctx) {
			const m = await get(ctx.cwd);
			const result = await m.sync.syncNow();
			m.index.sync();
			return text(result);
		},
	});
}
