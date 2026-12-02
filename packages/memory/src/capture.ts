import { readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { parseNote } from "@rackrot/pi-core/frontmatter";
import { walkMarkdown } from "@rackrot/pi-core/fs";
import { checkWrite } from "./decide.ts";
import { type Entry, transcriptOf } from "./digest.ts";
import { IMPORTANCE_GUIDE, normalizeExtraTags, normalizeTags, TYPES } from "./note.ts";
import { summary } from "./overview.ts";
import { captureReply } from "./schemas.ts";
import type { Summarize } from "./summary.ts";
import { TAG_RULES, vocabularyText } from "./tags.ts";
import { type Memory, memoryWrite, noteTarget, type WriteParams } from "./tools.ts";
import { recordUse, tracked } from "./usage.ts";
import { archiveRel, projectRel, type Tier } from "./vault.ts";

const KINDS = ["decision", "lesson", "rule", "fact"] as const;
const EXISTING_MAX = 80;
const TAGS_MAX = 50;

export const CAPTURE_SYSTEM = (max: number) =>
	[
		"You extract durable memories from a coding-agent session transcript, for a project's long-term notes.",
		`Reply with JSON only: {"notes":[{"title":"...","type":"decision|lesson|rule|fact","body":"...","tier":"project|user|global","importance":3,"tags":["topic"],"extra_tags":["keyword"],"supersedes":"path"}],"used":["path"]}. At most ${max} notes; {"notes":[]} when nothing qualifies, which is the usual case.`,
		"Keep only: decisions with their reasons (and rejected alternatives), lessons and root causes of problems, and rules, conventions or preferences the user stated.",
		"Never keep: status, progress, next steps, what was merely done, anything obvious from the code, anything already in the existing notes, secrets or credentials.",
		"One fact per note. Title: short noun phrase. Body: at most 600 characters, with the reason. Use absolute dates only if the transcript gives them.",
		'"tier": project (default) for facts about this repo; user for the user\'s own preferences about how work should be done; global for tools or environment facts that hold in every project.',
		`"importance": ${IMPORTANCE_GUIDE}.`,
		`"tags": ${TAG_RULES}`,
		'"extra_tags": up to 10 search keywords that are not tags (synonyms, library or product names, abbreviations); omit when none.',
		'"used": paths from "Notes in context" that the session actually applied (followed or relied on); [] when none. Only paths from that list.',
		'"supersedes": the path of an existing note this one replaces because a decision was reversed; omit otherwise.',
	].join("\n");

interface Proposal {
	title: string;
	type: (typeof KINDS)[number];
	body: string;
	tier: Tier;
	importance?: number;
	tags: string[];
	extra_tags: string[];
	supersedes?: string;
}

export const capturePrompt = (
	existing: string[],
	transcript: string,
	tags: string[] = [],
	context: string[] = [],
	vocabulary = "",
) =>
	`Tag vocabulary:\n${vocabulary || "(none)"}\n\nExisting notes:\n${existing.join("\n") || "(none)"}\n\nNotes in context:\n${context.join("\n") || "(none)"}\n\nExisting tags: ${tags.join(", ") || "(none)"}\n\nTranscript:\n\n${transcript}`;

function parseJson(reply: string): unknown {
	const start = reply.indexOf("{");
	const end = reply.lastIndexOf("}");
	if (start < 0 || end < start) return undefined;
	try {
		return JSON.parse(reply.slice(start, end + 1));
	} catch {}
}

/** The notes in a reply, or none when it is not the requested JSON. Invalid entries are dropped. */
export function parseProposals(reply: string, max: number): Proposal[] {
	const raw = parseJson(reply);
	const list = (raw as { notes?: unknown })?.notes;
	if (!Array.isArray(list)) return [];
	const out: Proposal[] = [];
	for (const n of list) {
		if (!n || typeof n !== "object") continue;
		const { title, type, body, supersedes, tier, importance, tags, extra_tags } = n as Record<
			string,
			unknown
		>;
		if (typeof title !== "string" || !title.trim() || title.length > 120) continue;
		if (typeof body !== "string" || !body.trim() || body.length > 1500) continue;
		if (!KINDS.includes(type as never) || !TYPES.includes(type as never)) continue;
		out.push({
			title: title.trim(),
			type: type as Proposal["type"],
			body: body.trim(),
			tier: tier === "user" || tier === "global" ? tier : "project",
			...(typeof importance === "number" &&
				Number.isInteger(importance) &&
				importance >= 1 &&
				importance <= 5 && { importance }),
			tags: normalizeTags(tags),
			extra_tags: normalizeExtraTags(extra_tags, normalizeTags(tags)),
			...(typeof supersedes === "string" && supersedes ? { supersedes } : {}),
		});
		if (out.length >= max) break;
	}
	return out;
}

/** Paths in the reply's `used` that are in `allowed`: the model may only cite notes it was shown. */
export function parseUsed(reply: string, allowed: string[]): string[] {
	const used = (parseJson(reply) as { used?: unknown } | undefined)?.used;
	return Array.isArray(used) ? [...new Set(used.filter((p) => allowed.includes(p)))] : [];
}

/** Notes this session was given or looked at: injected, read or written. */
function contextNotes(m: Memory): { path: string; line: string }[] {
	return [...new Set([...(m.injected ?? []), ...m.hashes.keys()])]
		.filter((p) => tracked(m, p))
		.map((path) => ({ path, line: `- ${posix.basename(path, ".md")} (${path})` }));
}

/** One line per existing project note, so the model neither repeats them nor supersedes a path that does not exist. */
function existingNotes(m: Memory): string[] {
	const dir = projectRel(m.cfg, m.project.slug);
	const lines: string[] = [];
	for (const path of walkMarkdown(m.cfg.root, dir)) {
		if (path.endsWith("/Overview.md")) continue;
		const note = parseNote(readFileSync(join(m.cfg.root, path), "utf8"));
		lines.push(`- ${path}: ${summary(note.fm, note.body)}`);
		if (lines.length >= EXISTING_MAX) break;
	}
	return lines;
}

/** The most used tags among unarchived notes, for the model to reuse. */
const vaultTags = (m: Memory) =>
	m.index
		.tagCounts((p) => !p.startsWith(`${archiveRel(m.cfg)}/`))
		.slice(0, TAGS_MAX)
		.map(([t]) => t);

/**
 * Asks the model for notes worth keeping from the transcript after `m.capture.cursor`, and writes
 * them through the same path as `memory_write` (secret scan, near-duplicate refusal, decision
 * checks). A title that already exists is never overwritten. Returns a one-line status; throws
 * only when `call` does, and then the cursor stays so the next run retries the same stretch.
 */
export async function captureNotes(
	m: Memory,
	call: Summarize,
	entries: (Entry & { id?: string })[],
): Promise<string> {
	const { capture: cfg } = m.cfg;
	const from = m.capture.cursor ? entries.findIndex((e) => e.id === m.capture.cursor) + 1 : 0;
	const fresh = entries.slice(from);
	const last = entries.at(-1)?.id;
	const { text, userMessages } = transcriptOf(fresh);
	if (!userMessages) return "no capture: nothing new";

	const context = contextNotes(m);
	const reply = await call(
		CAPTURE_SYSTEM(cfg.maxNotes),
		capturePrompt(
			existingNotes(m),
			text,
			vaultTags(m),
			context.map((c) => c.line),
			vocabularyText(m.cfg.tags.vocabulary),
		),
		captureReply(KINDS, cfg.maxNotes),
	);
	m.capture.cursor = last;
	recordUse(
		m,
		"cited",
		parseUsed(
			reply,
			context.map((c) => c.path),
		),
	);

	const written: string[] = [];
	for (const p of parseProposals(reply, cfg.maxNotes)) {
		const params: WriteParams = {
			title: p.title,
			type: p.type,
			body: p.body,
			scope: p.tier,
			source: "session",
			...(p.importance && { importance: p.importance }),
			...(p.tags.length && { tags: p.tags }),
			...(p.extra_tags.length && { extra_tags: p.extra_tags }),
			// User and Global notes reach every project, so a human reviews them whatever the mode.
			inbox: cfg.mode === "stage" || p.tier !== "project",
			...(p.supersedes && cfg.mode === "auto" && p.tier === "project"
				? { supersedes: [p.supersedes] }
				: {}),
		};
		try {
			const rel = noteTarget(m, params).rel;
			if (m.decider && (await checkWrite(m, m.decider, rel, params)).blocked) continue;
			memoryWrite(m, params);
			written.push(posix.basename(rel, ".md"));
		} catch {
			// near-duplicate, existing title, secret or bad supersedes path: skip this note, keep the rest
		}
	}
	return written.length
		? `captured ${written.length} note(s)${cfg.mode === "stage" ? " to Inbox/" : ""}: ${written.join(", ")}`
		: "no capture: nothing worth keeping";
}
