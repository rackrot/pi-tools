import {
	checkKindSubject,
	KINDS,
	type Kind,
	normalizeSubject,
	VERSIONED_KINDS,
} from "./subject.ts";

export const SCOPES = ["global", "project"] as const;
export type EntryScope = (typeof SCOPES)[number];
export const CONFIDENCE = ["high", "medium", "low"] as const;

export const DEFAULT_TTL_DAYS: Record<Kind, number> = {
	package: 90,
	framework: 90,
	topic: 180,
	practice: 365,
	comparison: 180,
	other: 180,
};

export const MAX = {
	title: 200,
	summary: 400,
	findings: 8000,
	question: 500,
	sources: 20,
	tags: 8,
};

export interface Source {
	url: string;
	title: string;
	/** Set by the tool, never by the agent. */
	accessedAt: string;
}

/** A validated entry, ready to store. */
export interface EntryInput {
	kind: Kind;
	subject: string;
	title: string;
	summary: string;
	findings: string;
	question: string;
	sources: Source[];
	tags: string[];
	confidence: (typeof CONFIDENCE)[number];
	/** Set by the tool, never by the agent. */
	researchedAt: string;
	ttlDays: number;
	version: string | null;
	scope: EntryScope;
}

// biome-ignore lint/suspicious/noControlCharactersInRegex: stripping control characters is the point
const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;
// biome-ignore lint/suspicious/noControlCharactersInRegex: stripping control characters is the point
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u2028\u2029]/g;

/** Text with ANSI escapes and control characters removed, since it is stored and shown to models later. */
export const clean = (s: string) => s.replace(ANSI, "").replace(CONTROL, "").trim();

const isObj = (v: unknown): v is Record<string, unknown> =>
	!!v && typeof v === "object" && !Array.isArray(v);

function text(o: Record<string, unknown>, key: string, max: number, required = true): string {
	const v = o[key];
	if (v === undefined || v === null || v === "") {
		if (required) throw new Error(`${key} is required`);
		return "";
	}
	if (typeof v !== "string") throw new Error(`${key} must be a string`);
	const s = clean(v);
	if (required && !s) throw new Error(`${key} is required`);
	if (s.length > max) throw new Error(`${key} is ${s.length} characters, the limit is ${max}`);
	return s;
}

const oneOf = <T extends string>(v: unknown, set: readonly T[], what: string): T => {
	if (!set.includes(v as T)) throw new Error(`${what} must be one of ${set.join(", ")}`);
	return v as T;
};

/**
 * Checks one entry from a tool call. Throws a message the agent can act on. `now` stamps
 * `researchedAt` and each source's `accessedAt`, so neither can be set by the caller.
 */
export function parseEntry(raw: unknown, now: Date): EntryInput {
	if (!isObj(raw)) throw new Error("entry must be an object");
	const kind = oneOf(raw.kind, KINDS, "kind");
	if (typeof raw.subject !== "string") throw new Error("subject is required");
	const subject = normalizeSubject(clean(raw.subject));
	checkKindSubject(kind, subject);

	const stamp = now.toISOString();
	if (!Array.isArray(raw.sources) || !raw.sources.length)
		throw new Error("sources is required: at least one { url, title }");
	if (raw.sources.length > MAX.sources) throw new Error(`at most ${MAX.sources} sources`);
	const sources = raw.sources.map((s): Source => {
		if (!isObj(s) || typeof s.url !== "string") throw new Error("each source needs a url");
		let url: URL;
		try {
			url = new URL(s.url.trim());
		} catch {
			throw new Error(`source url is not a URL: ${s.url}`);
		}
		if (url.protocol !== "https:" && url.protocol !== "http:")
			throw new Error(`source url must be http(s): ${s.url}`);
		return { url: url.href, title: text(s, "title", MAX.title, false), accessedAt: stamp };
	});

	let version: string | null = null;
	if (raw.version !== undefined && raw.version !== null && raw.version !== "")
		version = text(raw, "version", 64);
	if (VERSIONED_KINDS.includes(kind) && !version)
		throw new Error(
			`version is required for kind "${kind}": the version researched, or "unversioned" if it has none`,
		);

	let ttlDays = DEFAULT_TTL_DAYS[kind];
	if (raw.ttlDays !== undefined) {
		if (
			!Number.isInteger(raw.ttlDays) ||
			(raw.ttlDays as number) < 1 ||
			(raw.ttlDays as number) > 3650
		)
			throw new Error("ttlDays must be an integer from 1 to 3650");
		ttlDays = raw.ttlDays as number;
	}

	const tagList = Array.isArray(raw.tags) ? raw.tags : [];
	const tags = [
		...new Set(
			tagList
				.filter((t): t is string => typeof t === "string")
				.map((t) =>
					clean(t)
						.toLowerCase()
						.replace(/[^a-z0-9]+/g, "-")
						.replace(/^-+|-+$/g, ""),
				)
				.filter(Boolean),
		),
	].slice(0, MAX.tags);

	return {
		kind,
		subject,
		title: text(raw, "title", MAX.title),
		summary: text(raw, "summary", MAX.summary),
		findings: text(raw, "findings", MAX.findings),
		question: text(raw, "question", MAX.question, false),
		sources,
		tags,
		confidence:
			raw.confidence === undefined ? "medium" : oneOf(raw.confidence, CONFIDENCE, "confidence"),
		researchedAt: stamp,
		ttlDays,
		version,
		scope: raw.scope === undefined ? "global" : oneOf(raw.scope, SCOPES, "scope"),
	};
}
