import { type Static, Type } from "typebox";
import { schemaErrors } from "./schema.ts";

/**
 * Schemas for OKF v0.3 concept frontmatter (docs/okf/SPEC-0.3.md). Reading is lenient (spec 11.2):
 * `normalizeOkf` applies the consumer rules and nothing is rejected. Writing is strict: `okfErrors`
 * lists what a producer must fix. Unknown keys are allowed everywhere (4.1).
 */

/** RFC 3339 date-time with an offset, or a full-date (spec 5). */
const Timestamp = Type.String({
	pattern:
		"^\\d{4}-\\d{2}-\\d{2}(?:[Tt]\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?(?:[Zz]|[+-]\\d{2}:\\d{2}))?$",
	description: "RFC 3339 date-time with offset (2026-06-30T14:00:00Z) or date (2026-06-30)",
});
const Actor = Type.String({ minLength: 1, description: "an actor: human:<id>, team:<id>, ..." });
const open = { additionalProperties: true };

const Source = Type.Object(
	{
		resource: Type.String({ minLength: 1, description: "URL, bundle path, or scope descriptor" }),
		id: Type.Optional(Type.String({ minLength: 1, description: "key cited as a [^id] footnote" })),
		title: Type.Optional(Type.String()),
		author: Type.Optional(Actor),
		usage_count: Type.Optional(Type.Integer({ minimum: 0 })),
		last_modified: Type.Optional(Timestamp),
	},
	open,
);
const Generated = Type.Object({ by: Actor, at: Type.Optional(Timestamp) }, open);
const Verified = Type.Object({ by: Actor, at: Timestamp }, open);

export const STATUSES = ["draft", "stable", "deprecated"] as const;

export const OkfConcept = Type.Object(
	{
		type: Type.String({ minLength: 1, description: "kind of concept, e.g. Reference" }),
		title: Type.Optional(Type.String()),
		description: Type.Optional(Type.String({ description: "one-line summary" })),
		resource: Type.Optional(Type.String({ minLength: 1 })),
		tags: Type.Optional(Type.Array(Type.String({ minLength: 1 }))),
		sources: Type.Optional(Type.Array(Source)),
		generated: Type.Optional(Generated),
		verified: Type.Optional(Type.Union([Verified, Type.Array(Verified)])),
		status: Type.Optional(Type.Union(STATUSES.map((s) => Type.Literal(s)))),
		superseded_by: Type.Optional(
			Type.String({ minLength: 1, description: "path of the replacement" }),
		),
		stale_after: Type.Optional(Timestamp),
	},
	open,
);
export type OkfConcept = Static<typeof OkfConcept>;

/** Frontmatter of a bundle-root `index.md` (spec 8.1). */
export const OkfRootIndex = Type.Object(
	{
		okf_version: Type.Optional(Type.String()),
		title: Type.Optional(Type.String()),
		description: Type.Optional(Type.String()),
		license: Type.Optional(Type.String()),
	},
	open,
);

/** What a producer must fix before writing `fm` as a concept. */
export const okfErrors = (fm: Record<string, unknown>) => schemaErrors(OkfConcept, fm);

const empty = (v: unknown) =>
	v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);
const list = (v: unknown) => (Array.isArray(v) ? v : [v]);
const isObj = (v: unknown): v is Record<string, unknown> =>
	!!v && typeof v === "object" && !Array.isArray(v);
/** A YAML-native timestamp is the instant it says; a bare date is the start of that day in UTC. */
const ts = (v: unknown) => (v instanceof Date && !Number.isNaN(v.getTime()) ? v.toISOString() : v);

/**
 * Applies the consumer rules of spec 11.2 to parsed frontmatter: null, empty string and empty list
 * read as absent; a scalar where a list belongs is a one-item list (`tags` is never split at
 * commas); native timestamps become strings; an entry without its required key is dropped with a
 * warning. Unknown keys and out-of-vocabulary values are kept.
 */
export function normalizeOkf(fm: Record<string, unknown>): {
	fm: Record<string, unknown>;
	warnings: string[];
} {
	const warnings: string[] = [];
	const out: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(fm)) if (!empty(v)) out[k] = v;
	if ("tags" in out) out.tags = list(out.tags).filter((t) => !empty(t));
	if ("stale_after" in out) out.stale_after = ts(out.stale_after);
	const keep = (key: string, need: string[]) => {
		if (!(key in out)) return;
		const kept = list(out[key])
			.map((e) => (isObj(e) ? { ...e, ...("at" in e && { at: ts(e.at) }) } : e))
			.filter((e, i) => {
				const ok = isObj(e) && need.every((n) => !empty(e[n]));
				if (!ok) warnings.push(`${key}[${i}] is missing ${need.join(" and ")}; ignored`);
				return ok;
			});
		if (kept.length) out[key] = kept;
		else delete out[key];
	};
	keep("sources", ["resource"]);
	keep("verified", ["by", "at"]);
	if (isObj(out.generated) && "at" in out.generated)
		out.generated = { ...out.generated, at: ts(out.generated.at) };
	return { fm: out, warnings };
}
