import { posix } from "node:path";
import { type Frontmatter, serializeNote } from "@rackrot/pi-core/frontmatter";
import { OkfConcept } from "@rackrot/pi-core/okf";
import { schemaErrors } from "@rackrot/pi-core/schema";
import { Type } from "typebox";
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

/** A link target for a vault path, as OKF wants it: percent-encoded per segment, parentheses too. */
const encodePath = (p: string) =>
	p
		.split("/")
		.map((s) => encodeURIComponent(s).replace(/[()]/g, (c) => `%${c.charCodeAt(0).toString(16)}`))
		.join("/");

/** The path from the folder of `fromRel` to `toRel` (both vault-relative), percent-encoded: `../decisions/New%20note.md`. */
export const relPath = (fromRel: string, toRel: string) =>
	encodePath(posix.relative(posix.dirname(fromRel), toRel));

/** A relative markdown link `[Title](path.md)` from the note at `fromRel` to the note at `toRel`. */
export const linkTo = (fromRel: string, toRel: string, title: string) =>
	`[${title}](${relPath(fromRel, toRel)})`;

/** The vault path a relative link target (from a file at `fromRel`) points at; `/x` resolves from `bundleRoot`. */
export function resolveLink(fromRel: string, target: string, bundleRoot: string): string {
	let t = target.split("#")[0];
	try {
		t = decodeURIComponent(t);
	} catch {}
	return t.startsWith("/")
		? posix.normalize(posix.join(bundleRoot, t))
		: posix.normalize(posix.join(posix.dirname(fromRel), t));
}

/** Display title of a reference to a note: a legacy `[[Title]]` wikilink or a path, without folder and `.md`. */
export function refTitle(ref: string): string {
	const wiki = /^\[\[(.+?)(?:[|#].*)?\]\]$/.exec(ref.trim());
	if (wiki) return wiki[1];
	let base = posix.basename(ref.split("#")[0]);
	try {
		base = decodeURIComponent(base);
	} catch {}
	return base.replace(/\.md$/, "");
}

/** Handoff state (`open`/`done`): `x-pi-status`, else the legacy `status` key. */
export function handoffState(fm: Frontmatter): "open" | "done" | undefined {
	for (const v of [fm["x-pi-status"], fm.status]) if (v === "open" || v === "done") return v;
}

/** The title a note says replaced it, or undefined while it is current. Reads `superseded_by` as a path or a legacy `[[Title]]`. */
export function supersededBy(fm: Frontmatter): string | undefined {
	const v = fm.superseded_by;
	if (typeof v === "string" && v) return refTitle(v);
	return fm.status === "superseded" || fm.status === "deprecated" ? "a newer note" : undefined;
}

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

/** Frontmatter of a note we write: an OKF concept plus our own keys. Reading stays lenient; see `noteErrors`. */
export const MemoryNote = Type.Object(
	{
		...OkfConcept.properties,
		type: Type.Union(
			TYPES.map((t) => Type.Literal(t)),
			{ description: "kind of note" },
		),
		importance: Type.Optional(Type.Integer({ minimum: 1, maximum: 5 })),
		extra_tags: Type.Optional(Type.Array(Type.String({ minLength: 1 }))),
		lifecycle: Type.Optional(Type.Union(LIFECYCLES.map((l) => Type.Literal(l)))),
		"x-pi-status": Type.Optional(Type.Union([Type.Literal("open"), Type.Literal("done")])),
		pin: Type.Optional(Type.Boolean()),
	},
	{ additionalProperties: true },
);

/** What is wrong with frontmatter we are about to write; empty when it is a valid note. */
export const noteErrors = (fm: Frontmatter) => schemaErrors(MemoryNote, fm);

/** `serializeNote` for frontmatter built by code: throws on frontmatter that is not a valid note. */
export function serializeChecked(fm: Frontmatter, body: string): string {
	const errors = noteErrors(fm);
	if (errors.length) throw new Error(`Invalid note frontmatter: ${errors.join("; ")}`);
	return serializeNote(fm, body);
}
