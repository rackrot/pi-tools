import { readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { checkWrite } from "./decide.ts";
import { type Entry, transcriptOf } from "./digest.ts";
import { parseNote, TYPES } from "./note.ts";
import { summary } from "./overview.ts";
import type { Summarize } from "./summary.ts";
import { type Memory, memoryWrite, noteTarget, type WriteParams } from "./tools.ts";
import { projectRel, walkMarkdown } from "./vault.ts";

const KINDS = ["decision", "lesson", "rule", "fact"] as const;
const EXISTING_MAX = 80;

export const CAPTURE_SYSTEM = (max: number) =>
	[
		"You extract durable memories from a coding-agent session transcript, for a project's long-term notes.",
		`Reply with JSON only: {"notes":[{"title":"...","type":"decision|lesson|rule|fact","body":"...","supersedes":"path"}]}. At most ${max} notes; {"notes":[]} when nothing qualifies, which is the usual case.`,
		"Keep only: decisions with their reasons (and rejected alternatives), lessons and root causes of problems, and rules, conventions or preferences the user stated.",
		"Never keep: status, progress, next steps, what was merely done, anything obvious from the code, anything already in the existing notes, secrets or credentials.",
		"One fact per note. Title: short noun phrase. Body: at most 600 characters, with the reason. Use absolute dates only if the transcript gives them.",
		'"supersedes": the path of an existing note this one replaces because a decision was reversed; omit otherwise.',
	].join("\n");

interface Proposal {
	title: string;
	type: (typeof KINDS)[number];
	body: string;
	supersedes?: string;
}

export const capturePrompt = (existing: string[], transcript: string) =>
	`Existing notes:\n${existing.join("\n") || "(none)"}\n\nTranscript:\n\n${transcript}`;

/** The notes in a reply, or none when it is not the requested JSON. Invalid entries are dropped. */
export function parseProposals(reply: string, max: number): Proposal[] {
	const start = reply.indexOf("{");
	const end = reply.lastIndexOf("}");
	if (start < 0 || end < start) return [];
	let raw: unknown;
	try {
		raw = JSON.parse(reply.slice(start, end + 1));
	} catch {
		return [];
	}
	const list = (raw as { notes?: unknown })?.notes;
	if (!Array.isArray(list)) return [];
	const out: Proposal[] = [];
	for (const n of list) {
		if (!n || typeof n !== "object") continue;
		const { title, type, body, supersedes } = n as Record<string, unknown>;
		if (typeof title !== "string" || !title.trim() || title.length > 120) continue;
		if (typeof body !== "string" || !body.trim() || body.length > 1500) continue;
		if (!KINDS.includes(type as never) || !TYPES.includes(type as never)) continue;
		out.push({
			title: title.trim(),
			type: type as Proposal["type"],
			body: body.trim(),
			...(typeof supersedes === "string" && supersedes ? { supersedes } : {}),
		});
		if (out.length >= max) break;
	}
	return out;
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

	const reply = await call(CAPTURE_SYSTEM(cfg.maxNotes), capturePrompt(existingNotes(m), text));
	m.capture.cursor = last;

	const written: string[] = [];
	for (const p of parseProposals(reply, cfg.maxNotes)) {
		const params: WriteParams = {
			title: p.title,
			type: p.type,
			body: p.body,
			scope: "project",
			source: "session",
			inbox: cfg.mode === "stage",
			...(p.supersedes && cfg.mode === "auto" ? { supersedes: [p.supersedes] } : {}),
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
