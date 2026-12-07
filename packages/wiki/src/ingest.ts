import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { writeAtomic } from "@rackrot/pi-core/atomic";
import { findSecret, parseNote } from "@rackrot/pi-core/frontmatter";
import { type Entry, transcriptOf } from "@rackrot/pi-memory/src/digest.ts";
import type { TSchema } from "typebox";
import { type ApplyResult, applyProposal, type IngestContext } from "./apply.ts";
import { concepts } from "./render.ts";
import { IngestReply } from "./schemas.ts";
import { META, metaPath, readJson, TYPE_DIRS, type Wiki } from "./wiki.ts";

/** Fewer user messages than this is not worth a page (same bar as pi-memory's digests). */
const MIN_USER_MESSAGES = 3;
/** Newest part of a transcript kept when it is longer. */
const TRANSCRIPT_CHARS = 60_000;
const PAGE_LIST_MAX = 150;
const PAGE_BODIES_CHARS = 20_000;
const MEMORY_CHARS = 6000;

export const INGEST_SYSTEM = [
	"You maintain a human-readable wiki built from coding-agent sessions. You get one session transcript, the wiki's existing pages and, if present, the agent-memory digest of the session. Reply with the page changes this session justifies.",
	"",
	"Record when the session contains: a choice among options (with the alternatives and why), a reversed decision, a stated rule or convention, a measured result, or the root cause of a problem.",
	"Do not record: status or progress updates, anything obvious from reading the code, secrets or credentials, passing mentions, or speculation.",
	"",
	"Pages:",
	"- Always write exactly one `source` page at sources/<slug>.md summarizing this session, with a [^id] footnote citation on every claim.",
	"- Create a `topic` (topics/<slug>.md) or `entity` (entities/<slug>.md) page only when the subject is central to this session or already present in 2 or more sessions (existing pages show that). Otherwise put the content on the source page.",
	"- To change an existing page, return its path with the FULL new body: keep everything still true and add a dated entry (`## YYYY-MM-DD`) for this session; never one page per event. Only pages whose body is shown below can be updated; for others create a new page or leave them. Use `supersedes` only for an existing page this one replaces.",
	"- Paths: kebab-case slugs, `.md`. Links between pages are relative Markdown links only (e.g. `../topics/caching.md`), and every link must resolve to an existing or proposed page. No wikilinks, callouts, embeds or block references.",
	"- Each page lists `sources` ({id, resource, title?}). The footnote labels in the body ([^id]) must equal source ids. A session resource is `session:<id>#<from>-<to>`, where <from>-<to> are entry numbers shown as [n] in the transcript, both within the transcript.",
	"- confidence is high, medium or low. tags are kebab-case. title and description are one line each.",
	"- Never invent facts. Never include secrets; the transcript shows [redacted] where one was removed.",
	"",
	'Reply with JSON only, no code fence: {"pages":[{"path","type","title","description","tags","body","sources","confidence","supersedes"?}]}',
].join("\n");

export interface IngestDeps {
	/** One tool-less model call; production wiring is pi-core `callModel` with `wiki.model`. */
	model: (system: string, prompt: string, schema?: TSchema) => Promise<string>;
	/** Concrete `provider/model`, recorded on the pages. */
	modelName: string;
	/** pi-memory's agent folder under the vault, to read the session digest from. */
	agentDir?: string;
	now?: Date;
	commit?: boolean;
}

export interface Session {
	id: string;
	entries: Entry[];
}

export type IngestResult =
	| { status: "applied"; pages: string[] }
	| { status: "noop" | "skipped"; reason: string }
	| { status: "needs-review"; reason: string }
	| { status: "failed"; reasons: string[] };

/** Replaces secrets in one message: token by token, or the whole message when a secret spans tokens. */
export function redact(text: string): string {
	if (!findSecret(text)) return text;
	const out = text.replace(/\S+/g, (t) => (findSecret(t) ? "[redacted]" : t));
	return findSecret(out) ? "[redacted]" : out;
}

/**
 * The prose of the session, one `[n] User|Assistant: ...` paragraph per entry, where n is the entry
 * index that `session:<id>#<from>-<to>` citations refer to. Capped per message by `transcriptOf`
 * and in total (newest kept); secrets are redacted.
 */
export function buildTranscript(entries: Entry[]): { text: string; userMessages: number } {
	let userMessages = 0;
	const lines: string[] = [];
	for (const [i, e] of entries.entries()) {
		const t = transcriptOf([e]);
		if (!t.text) continue;
		userMessages += t.userMessages;
		lines.push(`[${i}] ${redact(t.text)}`);
	}
	let text = "";
	for (const l of lines.reverse()) {
		if (text.length + l.length > TRANSCRIPT_CHARS) break;
		text = `${l}\n\n${text}`;
	}
	return { text: text.trim(), userMessages };
}

/** Parses a JSONL session file into entries; unparsable lines are skipped. */
export function readSession(file: string): Entry[] {
	const out: Entry[] = [];
	for (const line of readFileSync(file, "utf8").split("\n")) {
		try {
			if (line.trim()) out.push(JSON.parse(line));
		} catch {}
	}
	return out;
}

function parseJson(reply: string): unknown {
	const start = reply.indexOf("{");
	const end = reply.lastIndexOf("}");
	if (start < 0 || end < start) return undefined;
	try {
		return JSON.parse(reply.slice(start, end + 1));
	} catch {}
}

/** Entry counts of the sessions that already have a source page, so pages may cite them. */
export function knownSessions(w: Wiki): Record<string, number> {
	const dir = join(w.dir, TYPE_DIRS.source);
	const out: Record<string, number> = {};
	if (!existsSync(dir)) return out;
	for (const f of readdirSync(dir)) {
		if (!f.endsWith(".md") || f === "index.md") continue;
		const { fm } = parseNote(readFileSync(join(dir, f), "utf8"));
		const id = fm["x-pi-wiki-session"];
		const n = fm["x-pi-wiki-entries"];
		if (typeof id === "string" && typeof n === "number") out[id] = n;
	}
	return out;
}

/** Existing pages: one metadata line each (capped), plus the bodies of the most recent topic/entity pages. */
export function wikiContext(w: Wiki): string {
	const all = concepts(w);
	const lines = all.slice(0, PAGE_LIST_MAX).map((c) => {
		const { fm } = parseNote(readFileSync(join(w.dir, c.rel), "utf8"));
		return `- ${c.rel} | ${String(fm.type)} | ${c.title} | ${c.description}`;
	});
	const bodies: string[] = [];
	let used = 0;
	const editable = all
		.filter((c) => !c.rel.startsWith(`${TYPE_DIRS.source}/`))
		.sort((a, b) => b.rel.localeCompare(a.rel));
	for (const c of editable) {
		const { body } = parseNote(readFileSync(join(w.dir, c.rel), "utf8"));
		if (used + body.length > PAGE_BODIES_CHARS) continue;
		used += body.length;
		bodies.push(`### ${c.rel}\n${body.trim()}`);
	}
	return [
		`Existing pages (${all.length}${all.length > PAGE_LIST_MAX ? `, first ${PAGE_LIST_MAX} listed` : ""}):`,
		lines.join("\n") || "(none)",
		"",
		"Bodies of pages you may update:",
		bodies.join("\n\n") || "(none)",
	].join("\n");
}

/** The session's pi-memory digest (`<agent>/Projects/<slug>/Log/<date> <id8>.md`), read-only and capped. */
function memoryDigest(w: Wiki, agentDir: string | undefined, id: string): string {
	if (!agentDir) return "";
	const projects = join(w.vault, agentDir, "Projects");
	if (!existsSync(projects)) return "";
	for (const slug of readdirSync(projects)) {
		const log = join(projects, slug, "Log");
		if (!existsSync(log)) continue;
		const f = readdirSync(log).find((n) => n.endsWith(` ${id.slice(0, 8)}.md`));
		if (f)
			return parseNote(readFileSync(join(log, f), "utf8"))
				.body.trim()
				.slice(0, MEMORY_CHARS);
	}
	return "";
}

export const reviewPath = (w: Wiki, id: string) => metaPath(w, join("review", `${id}.json`));

export interface ReviewItem {
	session: string;
	entryCount: number;
	model: string;
	at: string;
	reason: string;
	proposal: unknown;
}

/**
 * Turns one session into wiki pages: one model call, validated and applied all-or-nothing (see
 * `proposeAndApply`). Throws only when the model call does.
 */
export async function ingestSession(
	w: Wiki,
	deps: IngestDeps,
	session: Session,
): Promise<IngestResult> {
	const { text, userMessages } = buildTranscript(session.entries);
	if (userMessages < MIN_USER_MESSAGES)
		return { status: "skipped", reason: `only ${userMessages} user messages` };

	const digest = memoryDigest(w, deps.agentDir, session.id);
	const prompt = [
		`Session id: ${session.id}`,
		`Entries: ${session.entries.length} (cite as session:${session.id}#<from>-<to>, entry numbers 0-${session.entries.length - 1})`,
		"",
		wikiContext(w),
		"",
		digest ? `Agent-memory digest of this session:\n${digest}\n` : "",
		`Session transcript:\n\n${text}`,
	].join("\n");

	return proposeAndApply(w, deps, INGEST_SYSTEM, prompt, {
		sessionId: session.id,
		entryCount: session.entries.length,
		knownSessions: knownSessions(w),
		model: deps.modelName,
		now: deps.now,
		commit: deps.commit,
	});
}

/**
 * One model call whose reply is validated and applied by `applyProposal`. A rejected reply is
 * retried once with the reasons; if still rejected nothing is written and the result is `failed`.
 * An oversized proposal is saved under `.pi-wiki/review/`. Throws only when the model call does.
 */
export async function proposeAndApply(
	w: Wiki,
	deps: Pick<IngestDeps, "model" | "modelName" | "now">,
	system: string,
	prompt: string,
	ctx: IngestContext,
): Promise<IngestResult> {
	let reasons: string[] = [];
	let reply = "";
	for (let attempt = 0; attempt < 2; attempt++) {
		reply = await deps.model(
			system,
			attempt === 0
				? prompt
				: `${prompt}\n\nYour previous reply was rejected and nothing was written:\n${reasons.map((r) => `- ${r}`).join("\n")}\nFix every problem and reply with the full JSON again.`,
			IngestReply,
		);
		const proposal = parseJson(reply);
		const r: ApplyResult =
			proposal === undefined
				? { status: "rejected", reasons: ["reply is not a JSON object"] }
				: await applyProposal(w, proposal, ctx);
		if (r.status === "applied") return { status: "applied", pages: r.pages };
		if (r.status === "noop") return { status: "noop", reason: r.reason };
		if (r.status === "needs-review") {
			const item: ReviewItem = {
				session: ctx.sessionId,
				entryCount: ctx.entryCount,
				model: deps.modelName,
				at: (deps.now ?? new Date()).toISOString(),
				reason: r.reason,
				proposal: r.proposal,
			};
			mkdirSync(join(w.dir, META, "review"), { recursive: true });
			writeAtomic(reviewPath(w, ctx.sessionId), `${JSON.stringify(item, null, "\t")}\n`);
			return { status: "needs-review", reason: r.reason };
		}
		reasons = r.reasons;
	}
	return { status: "failed", reasons };
}

export const listReviews = (w: Wiki): ReviewItem[] => {
	const dir = metaPath(w, "review");
	if (!existsSync(dir)) return [];
	return readdirSync(dir)
		.filter((f) => f.endsWith(".json"))
		.map((f) => readJson<ReviewItem | undefined>(join(dir, f), undefined))
		.filter((i): i is ReviewItem => !!i);
};

/** Applies a saved proposal, ignoring the page-count limit that sent it to review. */
export async function applyReview(w: Wiki, id: string, deps: Pick<IngestDeps, "now" | "commit">) {
	const item = readJson<ReviewItem | undefined>(reviewPath(w, id), undefined);
	if (!item) throw new Error(`no review item for session ${id}`);
	const r = await applyProposal({ ...w, maxPages: Number.POSITIVE_INFINITY }, item.proposal, {
		sessionId: item.session,
		entryCount: item.entryCount,
		knownSessions: knownSessions(w),
		model: item.model,
		...deps,
	});
	if (r.status === "applied" || r.status === "noop") rmSync(reviewPath(w, id));
	return r;
}

export const rejectReview = (w: Wiki, id: string) => rmSync(reviewPath(w, id), { force: true });
