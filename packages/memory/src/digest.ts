import { existsSync, mkdirSync } from "node:fs";
import { join, posix } from "node:path";
import { writeAtomic } from "@rackrot/pi-core/atomic";
import { findSecret, hashText } from "@rackrot/pi-core/frontmatter";
import { serializeChecked } from "./note.ts";
import { refreshIndex } from "./overview.ts";
import { type Summarize, withinLength } from "./summary.ts";
import type { Memory } from "./tools.ts";
import { projectRel } from "./vault.ts";

const MESSAGE_CHARS = 1500;
const TRANSCRIPT_CHARS = 24000;
const MAX_DIGEST_CHARS = 6000;
/** Fewer user messages than this is not worth a digest. */
const MIN_USER_MESSAGES = 3;

export const DIGEST_SYSTEM = [
	"You write a digest of one coding-agent session, to be searched later when someone asks why something was done.",
	"Write 5-20 terse, factual lines in markdown: what was asked, decisions made and why (including rejected alternatives), problems found and their causes, outcomes, and anything left unresolved.",
	"Use absolute dates only if they appear in the transcript. Never invent facts. Never include secrets, tokens or credentials.",
	"Reply with the digest body only: no frontmatter, no code fence, no title.",
].join("\n");

export interface Entry {
	id?: string;
	type: string;
	message?: { role?: string; content?: unknown };
}

const textOf = (content: unknown): string =>
	typeof content === "string"
		? content
		: Array.isArray(content)
			? content
					.map((p) => (p && p.type === "text" && typeof p.text === "string" ? p.text : ""))
					.join("\n")
			: "";

/** The user and assistant prose of a session, newest kept when it exceeds the cap. Tool calls and results are dropped. */
export function transcriptOf(entries: Entry[]): { text: string; userMessages: number } {
	const lines: string[] = [];
	let userMessages = 0;
	for (const e of entries) {
		const role = e.message?.role;
		if (e.type !== "message" || (role !== "user" && role !== "assistant")) continue;
		const t = textOf(e.message?.content).trim();
		if (!t) continue;
		if (role === "user") userMessages++;
		lines.push(`${role === "user" ? "User" : "Assistant"}: ${t.slice(0, MESSAGE_CHARS)}`);
	}
	let text = "";
	for (const l of lines.reverse()) {
		if (text.length + l.length > TRANSCRIPT_CHARS) break;
		text = `${l}\n\n${text}`;
	}
	return { text: text.trim(), userMessages };
}

/**
 * Writes `Log/<date> <session>.md` for the project from the session's prose. Returns a one-line
 * status; throws only when `summarize` does. A digest is a log note: searchable, never injected.
 */
export async function digestSession(
	m: Memory,
	summarize: Summarize,
	session: { id: string; entries: Entry[] },
): Promise<string> {
	const { text, userMessages } = transcriptOf(session.entries);
	if (userMessages < MIN_USER_MESSAGES) return "no digest: session too short";
	const day = new Date().toISOString().slice(0, 10);
	const rel = posix.join(
		projectRel(m.cfg, m.project.slug),
		"Log",
		`${day} ${session.id.slice(0, 8)}.md`,
	);
	if (existsSync(join(m.cfg.root, rel))) return "no digest: already written";

	const first = (await summarize(DIGEST_SYSTEM, `Session transcript:\n\n${text}`)).trim();
	if (!first) return "rejected: model returned nothing";
	const out = await withinLength(summarize, DIGEST_SYSTEM, first, MAX_DIGEST_CHARS);
	if (out.length > MAX_DIGEST_CHARS) return "rejected: digest is too long";
	const secret = findSecret(out);
	if (secret) return `rejected: digest looks like it contains a secret (${secret})`;

	const now = new Date().toISOString();
	const body = serializeChecked(
		{ type: "log", created: now, updated: now, source: "session", session: session.id },
		`# Session ${day}\n\n${out}`,
	);
	mkdirSync(join(m.cfg.root, posix.dirname(rel)), { recursive: true });
	writeAtomic(join(m.cfg.root, rel), body, null);
	m.hashes.set(rel, hashText(body));
	m.index.indexFile(rel);
	m.sync.mark(rel, m.project.slug);
	refreshIndex(m);
	return "session digest written";
}
