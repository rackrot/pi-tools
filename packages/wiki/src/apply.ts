import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { writeAtomic } from "@rackrot/pi-core/atomic";
import { findSecret, hashText, parseNote, setField } from "@rackrot/pi-core/frontmatter";
import { okfErrors } from "@rackrot/pi-core/okf";
import { parse, stringify } from "yaml";
import { resolveLink, stripCode } from "./links.ts";
import { appendLog, link, refreshIndexes } from "./render.ts";
import {
	commitWiki,
	type PageType,
	pagePath,
	readState,
	type State,
	TYPE_DIRS,
	type Wiki,
	writeState,
} from "./wiki.ts";

export const MAX_BODY_LINES = 800;
const CONFIDENCE = ["high", "medium", "low"];
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SOURCE_ID = /^[A-Za-z0-9_-]+$/;

/** Ids of synthesis passes (`synthesis-<hash8>`): they rewrite topics and entities, never source pages. */
export const isSynthesis = (id: string) => id.startsWith("synthesis-");

export interface Source {
	id: string;
	resource: string;
	title?: string;
}

/** One page the model wants written. `path` is relative to the wiki folder. */
export interface PageUpsert {
	path: string;
	type: PageType;
	title: string;
	description: string;
	tags: string[];
	body: string;
	sources: Source[];
	confidence: "high" | "medium" | "low";
	/** Existing pages this one replaces; they become `deprecated` with `superseded_by` pointing here. */
	supersedes?: string[];
}

export interface IngestContext {
	sessionId: string;
	/** Entries in the session, bounding `session:<id>#<from>-<to>` citations. */
	entryCount: number;
	/** Other sessions a source may cite, with their entry counts. */
	knownSessions?: Record<string, number>;
	/** Concrete `provider/model`, recorded as `generated.by: pi-wiki/<model>`. */
	model: string;
	now?: Date;
	/** Commit the wiki's own paths; default true. */
	commit?: boolean;
	/** Test seam: runs after the pages are written and before indexes, log and state. A throw there is a crash. */
	afterPages?: () => void;
}

export type ApplyResult =
	| { status: "applied"; pages: string[]; committed: boolean; commitError?: string }
	| { status: "noop"; reason: string }
	| { status: "rejected"; reasons: string[] }
	| { status: "needs-review"; reason: string; proposal: unknown };

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);
const oneLine = (v: unknown, max: number): v is string =>
	typeof v === "string" && v.trim() !== "" && v.length <= max && !/[\r\n]/.test(v);

/** The reason a body leaves the CommonMark + GFM tables/footnotes subset or its size cap, if any. */
function bodyProblem(body: string): string | undefined {
	if (body.split("\n").length > MAX_BODY_LINES) return `body is over ${MAX_BODY_LINES} lines`;
	const text = stripCode(body);
	if (/\[\[|!\[/.test(text)) return "body uses a wikilink or embed; use relative Markdown links";
	if (/^\s*>\s*\[!/m.test(text)) return "body uses an Obsidian callout";
	if (/\s\^[A-Za-z0-9-]+\s*$/m.test(text)) return "body uses a block reference";
}

function sourceProblem(s: Source, ctx: IngestContext): string | undefined {
	if (/^https?:\/\/\S+$/.test(s.resource)) return;
	const m = /^session:([^#\s]+)(?:#(\d+)-(\d+))?$/.exec(s.resource);
	if (!m) return `source ${s.id}: resource must be an http(s) URL or session:<id>[#<from>-<to>]`;
	const count = m[1] === ctx.sessionId ? ctx.entryCount : ctx.knownSessions?.[m[1]];
	if (count === undefined) return `source ${s.id}: unknown session ${m[1]}`;
	if (m[2] !== undefined && !(Number(m[2]) <= Number(m[3]) && Number(m[3]) < count))
		return `source ${s.id}: entries ${m[2]}-${m[3]} are outside the session's ${count} entries`;
}

/** Why a relative link in `from`'s body does not point inside the wiki at something that exists or is proposed. */
function linkProblem(w: Wiki, from: string, target: string, proposed: Set<string>) {
	const r = resolveLink(from, target);
	if (!r) return;
	if ("error" in r) return r.error;
	if (!proposed.has(r.rel) && !existsSync(join(w.dir, r.rel)))
		return `link ${target} does not resolve`;
}

/** Splits an untrusted model proposal into pages, with a reason for everything wrong with it. */
function check(
	w: Wiki,
	raw: unknown,
	ctx: IngestContext,
): { pages: PageUpsert[]; reasons: string[] } {
	const reasons: string[] = [];
	const pages: PageUpsert[] = [];
	const list = isObj(raw) && Array.isArray(raw.pages) ? raw.pages : undefined;
	if (!list?.length)
		return { pages, reasons: ["proposal must be { pages: [...] } with at least one page"] };
	const paths = new Set(list.map((p) => (isObj(p) && typeof p.path === "string" ? p.path : "")));
	for (const [i, p] of list.entries()) {
		const at = isObj(p) && typeof p.path === "string" ? p.path : `pages[${i}]`;
		const bad = (msg: string) => reasons.push(`${at}: ${msg}`);
		if (!isObj(p)) {
			bad("not an object");
			continue;
		}
		const type = (Object.keys(TYPE_DIRS) as PageType[]).find((t) => t === p.type);
		if (!type) bad("missing or unknown type");
		const loc =
			typeof p.path === "string" ? pagePath(w, p.path) : { error: "path must be a string" };
		if ("error" in loc) bad(loc.error);
		else if (type && !p.path?.toString().startsWith(`${TYPE_DIRS[type]}/`))
			bad(`a ${type} page belongs in ${TYPE_DIRS[type]}/`);
		if (isSynthesis(ctx.sessionId) && (type === "source" || String(p.path).startsWith("sources/")))
			bad("synthesis may not write source pages");
		if (!oneLine(p.title, 200)) bad("title must be one non-empty line");
		if (!oneLine(p.description, 300)) bad("description must be one non-empty line");
		if (!CONFIDENCE.includes(p.confidence as string)) bad("confidence must be high, medium or low");
		if (typeof p.body !== "string" || !p.body.trim()) bad("body is empty");
		else {
			const problem = bodyProblem(p.body);
			if (problem) bad(problem);
		}
		const tags = p.tags ?? [];
		if (!Array.isArray(tags) || tags.some((t) => typeof t !== "string" || !SLUG.test(t)))
			bad("tags must be kebab-case strings");

		const sources = p.sources ?? [];
		if (!Array.isArray(sources)) {
			bad("sources must be a list");
			continue;
		}
		const ids = new Set<string>();
		for (const s of sources) {
			if (
				!isObj(s) ||
				typeof s.id !== "string" ||
				!SOURCE_ID.test(s.id) ||
				!oneLine(s.resource, 500)
			) {
				bad("each source needs an id ([A-Za-z0-9_-]) and a one-line resource");
				continue;
			}
			if (ids.has(s.id)) bad(`source id ${s.id} is used twice`);
			ids.add(s.id);
			if (s.title !== undefined && !oneLine(s.title, 200))
				bad(`source ${s.id}: title must be one line`);
			const problem = sourceProblem(s as unknown as Source, ctx);
			if (problem) bad(problem);
		}
		const supersedes = p.supersedes ?? [];
		if (!Array.isArray(supersedes) || supersedes.some((s) => typeof s !== "string"))
			bad("supersedes must be a list of paths");
		else
			for (const old of supersedes as string[]) {
				const o = pagePath(w, old);
				if ("error" in o || !existsSync(o.abs) || old === p.path || paths.has(old))
					bad(`supersedes ${old}: must be an existing page that is not part of this proposal`);
			}
		const secret = findSecret(JSON.stringify(p));
		if (secret) bad(`looks like it contains a secret (${secret})`);
		if (!reasons.some((r) => r.startsWith(`${at}:`)))
			pages.push({
				...(p as unknown as PageUpsert),
				tags: tags as string[],
				sources: sources as Source[],
			});
	}
	if (paths.size !== list.length) reasons.push("two pages share a path");
	return { pages, reasons };
}

const flow = (v: unknown) => stringify(v, { collectionStyle: "flow", lineWidth: 0 }).trim();
const generatedLine = (by: string, at: string) =>
	`{ by: ${JSON.stringify(by)}, at: ${JSON.stringify(at)} }`;

/** The existing sources with the proposal's merged in by id, keeping any keys a human added. */
function mergeSources(old: unknown, add: Source[]): Source[] | undefined {
	if (old !== undefined && !Array.isArray(old)) return undefined;
	const merged = structuredClone(old ?? []) as Json[];
	for (const s of add) {
		const i = merged.findIndex((m) => isObj(m) && m.id === s.id);
		if (i < 0) merged.push({ ...s });
		else merged[i] = { ...merged[i], ...s };
	}
	return merged as unknown as Source[];
}

interface Plan {
	path: string;
	title: string;
	/** New file text, or undefined when the file is already as proposed. */
	text?: string;
	expect: string | null;
	action: "Creation" | "Update" | "Deprecation";
}

/**
 * Builds the text of every file this proposal changes without touching disk, or says why it
 * cannot. Existing pages are patched field by field with `setField` and the result is re-parsed:
 * every key we did not set (`verified`, unknown keys) must parse to exactly what it was.
 */
function plan(
	w: Wiki,
	pages: PageUpsert[],
	ctx: IngestContext,
	at: string,
	reasons: string[],
): Plan[] {
	const out: Plan[] = [];
	const day = at.slice(0, 10);
	const proposed = new Set(pages.map((p) => p.path));
	const generated = generatedLine(`pi-wiki/${ctx.model}`, at);
	for (const p of pages) {
		const bad = (msg: string) => reasons.push(`${p.path}: ${msg}`);
		const abs = join(w.dir, p.path);
		const old = existsSync(abs) ? readFileSync(abs, "utf8") : undefined;
		const prev = old === undefined ? undefined : parseNote(old);
		if (prev && prev.fm.type !== p.type) {
			bad(`exists with type ${String(prev.fm.type)}, not ${p.type}`);
			continue;
		}
		const sources = mergeSources(prev?.fm.sources, p.sources);
		if (!sources) {
			bad("existing sources is not a list");
			continue;
		}
		const ids = new Set(sources.map((s) => s.id));
		const text = stripCode(p.body);
		for (const m of text.matchAll(/\[\^([^\]\s]+)\]/g))
			if (!ids.has(m[1])) bad(`footnote [^${m[1]}] has no matching source id`);
		for (const m of text.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
			const problem = linkProblem(w, p.path, m[1], proposed);
			if (problem) bad(problem);
		}

		const fields: Record<string, unknown> = {
			title: p.title,
			description: p.description,
			tags: p.tags,
			...(sources.length ? { sources } : {}),
			confidence: p.confidence,
		};
		let next: string;
		if (!prev || old === undefined) {
			const lines = [
				`type: ${p.type}`,
				...Object.entries(fields).map(([k, v]) => `${k}: ${flow(v)}`),
				`generated: ${generated}`,
				"status: draft",
				`updated: ${day}`,
				...(p.type === "source"
					? [
							`x-pi-wiki-session: ${JSON.stringify(ctx.sessionId)}`,
							`x-pi-wiki-entries: ${ctx.entryCount}`,
						]
					: []),
			];
			next = `---\n${lines.join("\n")}\n---\n\n${p.body.trim()}\n`;
			fields.generated = parse(generated);
			fields.updated = day;
		} else {
			const changed = Object.entries(fields).filter(([k, v]) => !isDeepStrictEqual(prev.fm[k], v));
			if (!changed.length && prev.body.trim() === p.body.trim()) {
				out.push({ path: p.path, title: p.title, expect: hashText(old), action: "Update" });
				continue;
			}
			let patched = old;
			for (const [k, v] of changed) patched = setField(patched, k, flow(v));
			patched = setField(setField(patched, "generated", generated), "updated", day);
			next = `---\n${parseNote(patched).fmText}\n---\n\n${p.body.trim()}\n`;
			fields.generated = parse(generated);
			fields.updated = day;
		}
		const got = parseNote(next).fm;
		// A page keeps the problems it already had (older pages, hand edits); only new ones are rejected.
		const prevErrors = prev ? okfErrors(prev.fm) : [];
		for (const e of okfErrors(got))
			if (!prevErrors.includes(e)) bad(`frontmatter is not valid OKF: ${e}`);
		const wrong = Object.keys(fields).filter((k) => !isDeepStrictEqual(got[k], fields[k]));
		const lost = Object.keys(prev?.fm ?? {}).filter(
			(k) => !(k in fields) && !isDeepStrictEqual(got[k], prev?.fm[k]),
		);
		if (wrong.length || lost.length)
			bad(
				`frontmatter cannot be patched safely (${[...wrong, ...lost].join(", ")}); fix the page by hand`,
			);
		else
			out.push({
				path: p.path,
				title: p.title,
				text: next,
				expect: old === undefined ? null : hashText(old),
				action: prev ? "Update" : "Creation",
			});
	}

	for (const p of pages)
		for (const oldPath of p.supersedes ?? []) {
			const abs = join(w.dir, oldPath);
			const old = readFileSync(abs, "utf8");
			const prev = parseNote(old);
			const to = posix.relative(posix.dirname(oldPath), p.path);
			const fields = { status: "deprecated", superseded_by: to, updated: day };
			let patched = old;
			for (const [k, v] of Object.entries(fields)) patched = setField(patched, k, flow(v));
			const got = parseNote(patched).fm;
			const lost = Object.keys(prev.fm).filter(
				(k) => !(k in fields) && !isDeepStrictEqual(got[k], prev.fm[k]),
			);
			if (typeof prev.fm.type !== "string" || lost.length || got.status !== "deprecated")
				reasons.push(`${oldPath}: cannot be deprecated safely; fix the page by hand`);
			else
				out.push({
					path: oldPath,
					title: typeof prev.fm.title === "string" ? prev.fm.title : oldPath,
					text:
						prev.fm.status === "deprecated" && prev.fm.superseded_by === to ? undefined : patched,
					expect: hashText(old),
					action: "Deprecation",
				});
		}
	return out;
}

/**
 * Validates a model's page proposal in code and applies it all-or-nothing: on any problem nothing
 * on disk changes and the reasons come back. Applied sessions are recorded in
 * `.pi-wiki/state.json` last, so a crash is resumed by running the same apply again, and a
 * finished session is a no-op.
 */
export async function applyProposal(
	w: Wiki,
	proposal: unknown,
	ctx: IngestContext,
): Promise<ApplyResult> {
	const state = readState(w);
	if (state.processed[ctx.sessionId]) return { status: "noop", reason: "session already ingested" };
	if (
		isSynthesis(ctx.sessionId) &&
		isObj(proposal) &&
		Array.isArray(proposal.pages) &&
		!proposal.pages.length
	) {
		// Nothing to promote: remember it, so an unchanged wiki is not asked again.
		const at = (ctx.now ?? new Date()).toISOString();
		writeState(w, {
			...state,
			processed: { ...state.processed, [ctx.sessionId]: { hash: "", at, pages: [] } },
		});
		return { status: "noop", reason: "nothing to synthesize" };
	}
	if (isObj(proposal) && Array.isArray(proposal.pages) && proposal.pages.length > w.maxPages)
		return {
			status: "needs-review",
			reason: `${proposal.pages.length} pages is over the limit of ${w.maxPages}`,
			proposal,
		};

	const { pages, reasons } = check(w, proposal, ctx);
	const hash = hashText(JSON.stringify({ session: ctx.sessionId, proposal }));
	// A retry of the same apply keeps the first attempt's time and actions, so nothing is logged twice.
	const resume =
		state.pending?.session === ctx.sessionId && state.pending.hash === hash
			? state.pending
			: undefined;
	const at = resume?.at ?? (ctx.now ?? new Date()).toISOString();
	const plans = reasons.length ? [] : plan(w, pages, ctx, at, reasons);
	if (reasons.length) return { status: "rejected", reasons };

	const todo = plans.filter((p) => p.text !== undefined);
	const pending: NonNullable<State["pending"]> = resume ?? {
		session: ctx.sessionId,
		hash,
		at,
		actions: Object.fromEntries(todo.map((p) => [p.path, p.action as "Creation" | "Update"])),
	};
	writeState(w, { ...state, pending });

	// Stage 1, undone as a whole if another writer got there first.
	const undo: [string, string | null][] = [];
	try {
		for (const p of todo) {
			const abs = join(w.dir, p.path);
			undo.push([abs, existsSync(abs) ? readFileSync(abs, "utf8") : null]);
			mkdirSync(dirname(abs), { recursive: true });
			writeAtomic(abs, p.text as string, p.expect);
		}
	} catch (e) {
		for (const [abs, text] of undo.reverse())
			text === null ? unlinkSync(abs) : writeFileSync(abs, text);
		return { status: "rejected", reasons: [(e as Error).message] };
	}
	ctx.afterPages?.();

	// Stage 2 only writes derived files and state, so a retry can always finish it.
	const { all } = refreshIndexes(w);
	const synthesis = isSynthesis(ctx.sessionId);
	const short = ctx.sessionId.slice(0, 8);
	const from = synthesis ? "synthesis" : `session ${short}`;
	const bullets = plans.flatMap((p) => {
		const action = pending.actions[p.path] ?? (p.text !== undefined ? p.action : undefined);
		if (!action) return [];
		const here = link(p.title, p.path);
		return [
			action === "Creation"
				? `* **Creation**: Added ${here} from ${from}.`
				: action === "Update"
					? `* **Update**: Revised ${here} from ${from}.`
					: `* **Deprecation**: Retired ${here} in favour of a newer page, from ${from}.`,
		];
	});
	appendLog(w, at.slice(0, 10), bullets);
	const names = plans.map((p) => p.path);
	const { pending: _done, ...rest } = readState(w);
	writeState(w, {
		...rest,
		processed: { ...rest.processed, [ctx.sessionId]: { hash, at, pages: names } },
	});

	if (ctx.commit === false) return { status: "applied", pages: names, committed: false };
	try {
		const committed = await commitWiki(
			w,
			[...names, ...all, "log.md", ".pi-wiki/state.json"],
			`wiki: ${synthesis ? "synthesize" : `ingest session ${short}`} (${names.length} page${names.length === 1 ? "" : "s"})`,
		);
		return { status: "applied", pages: names, committed };
	} catch (e) {
		return { status: "applied", pages: names, committed: false, commitError: (e as Error).message };
	}
}
