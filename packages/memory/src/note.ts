import { createHash } from "node:crypto";
import { parse, stringify } from "yaml";
import { aliasTag } from "./tags.ts";

export const TYPES = [
	"rule",
	"decision",
	"fact",
	"lesson",
	"log",
	"handoff",
	"reference",
	"overview",
] as const;
export type NoteType = (typeof TYPES)[number];

export type Frontmatter = Record<string, unknown>;

export interface ParsedNote {
	fm: Frontmatter;
	/** The raw frontmatter text, for indexing. */
	fmText: string;
	body: string;
}

const FM = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

/** Splits frontmatter from body. Human notes may have broken YAML; that reads as no frontmatter. */
export function parseNote(text: string): ParsedNote {
	const m = FM.exec(text);
	if (!m) return { fm: {}, fmText: "", body: text };
	try {
		const fm = parse(m[1]) as unknown;
		if (fm && typeof fm === "object" && !Array.isArray(fm))
			return { fm: fm as Frontmatter, fmText: m[1], body: text.slice(m[0].length) };
	} catch {}
	return { fm: {}, fmText: "", body: text };
}

export const serializeNote = (fm: Frontmatter, body: string) =>
	`---\n${stringify(fm)}---\n\n${body.trim()}\n`;

/** Sets one top-level frontmatter line in raw note text (adding frontmatter if absent), leaving every other line as written. */
export function setField(text: string, key: string, value: string | number): string {
	const line = `${key}: ${value}`;
	const m = FM.exec(text);
	if (!m) return `---\n${line}\n---\n\n${text}`;
	const re = new RegExp(`^${key}:.*$`, "m");
	const fm = re.test(m[1]) ? m[1].replace(re, line) : `${m[1]}\n${line}`;
	return `---\n${fm}\n---\n${text.slice(m[0].length)}`;
}

/** The title a note says replaced it, or undefined while it is current. */
export function supersededBy(fm: Frontmatter): string | undefined {
	const v = fm.superseded_by;
	if (typeof v === "string" && v) return v.replace(/^\[\[|\]\]$/g, "");
	return fm.status === "superseded" ? "a newer note" : undefined;
}

export const hashText = (s: string) => createHash("sha256").update(s).digest("hex");

/** A file name from a title: path separators and Obsidian-reserved characters become spaces. */
export function safeName(title: string): string {
	return title
		.replace(/[\\/:*?"<>|#^[\]\0]/g, " ")
		.replace(/\s+/g, " ")
		.trim()
		.replace(/^[.\s]+/, "")
		.slice(0, 100)
		.trim();
}

const SECRETS: [string, RegExp][] = [
	["AWS access key", /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
	["GitHub token", /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,})\b/],
	["private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
	["API key (sk-)", /\bsk-[A-Za-z0-9_-]{20,}/],
	// A value with letters and a digit; env references (`${TOKEN}`, `process.env.TOKEN`) and prose are fine.
	[
		"credential assignment",
		/(?:password|secret|token)\s*[:=]\s*["'`]?(?!\$|process\.env|os\.environ)(?=\S*\d)(?=\S*[A-Za-z])\S{12,}/i,
	],
];

/** Name of the first secret pattern the text matches, if any. */
export const findSecret = (text: string) => SECRETS.find(([, re]) => re.test(text))?.[0];

const words = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu));

/** Jaccard similarity of the word sets of two texts, 0..1. */
export function similarity(a: string, b: string): number {
	const x = words(a);
	const y = words(b);
	let both = 0;
	for (const w of x) if (y.has(w)) both++;
	return both / (x.size + y.size - both || 1);
}

/** A new note this similar (word sets of title and body) to an existing one is refused as a duplicate. */
export const DUPLICATE_THRESHOLD = 0.6;

/** The 1-5 importance scale, shared by the tool description and the capture and judge prompts. */
export const IMPORTANCE_GUIDE =
	"importance 1-5: 1 = specifics of code that changes often (paths, function names, line numbers); 2 = short-lived task context; 3 = project decision or fact (default); 4 = durable convention or constraint; 5 = user preference stated repeatedly across sessions or repos";

/** A note's importance: an integer 1-5, or 3 when missing or invalid. */
export function importance(fm: Frontmatter): number {
	const v = fm.importance;
	return typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 5 ? v : 3;
}

export const MAX_TAGS = 5;
export const MAX_EXTRA_TAGS = 10;

/** One tag in kebab-case after alias mapping (`C++` is `cpp`); empty when nothing usable is left. */
export function normalizeTag(raw: unknown): string {
	return typeof raw === "string"
		? aliasTag(raw)
				.toLowerCase()
				.replace(/[^\p{L}\p{N}]+/gu, "-")
				.replace(/^-|-$/g, "")
		: "";
}

/** Normalised, deduplicated tags, at most `max`; anything that is not a non-empty string is dropped. */
export function normalizeTags(tags: unknown, max = MAX_TAGS): string[] {
	if (!Array.isArray(tags)) return [];
	return [...new Set(tags.map(normalizeTag).filter(Boolean))].slice(0, max);
}

/** Free-form search keywords (synonyms, product names); not tags, so never counted, merged or capped at MAX_TAGS. */
export const normalizeExtraTags = (extra: unknown, tags: string[] = []) =>
	normalizeTags(extra, MAX_EXTRA_TAGS + tags.length)
		.filter((t) => !tags.includes(t))
		.slice(0, MAX_EXTRA_TAGS);

export const LIFECYCLES = ["draft", "active", "deprecated", "archived"] as const;
export type Lifecycle = (typeof LIFECYCLES)[number];
