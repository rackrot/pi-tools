import { type Static, Type } from "typebox";
import { IMPORTANCE_GUIDE } from "./note.ts";
/** The vault-wide `Agent/.consolidate/state.json`. */
export const VaultState = Type.Object(
	{
		layoutVersion: Type.Optional(Type.Integer()),
		lastRun: Type.Optional(Type.String()),
		lastFull: Type.Optional(Type.String()),
		deleteConfirmed: Type.Optional(Type.Boolean()),
	},
	{ additionalProperties: true },
);
export type VaultState = Static<typeof VaultState>;

/** The paths a session wrote and has not committed, with the label for each. */
export const Journal = Type.Array(Type.Tuple([Type.String(), Type.String()]));

/** Reply schemas for the model calls; each is also what the model is shown as the required format. */

export const NoteReply = Type.Object({
	title: Type.String({ minLength: 1 }),
	body: Type.String({ minLength: 1 }),
});

export const TagsReply = Type.Object({
	tags: Type.Record(Type.String(), Type.Array(Type.String()), {
		description: "note number to its tags",
	}),
});

export const TagMapReply = Type.Object({
	map: Type.Record(Type.String(), Type.String(), { description: "tag to its canonical tag" }),
});

export const VerdictReply = Type.Object({
	verdict: Type.Union([Type.Literal("act"), Type.Literal("reject"), Type.Literal("unsure")]),
	reason: Type.String(),
});

export const captureReply = (kinds: readonly string[], maxNotes: number) =>
	Type.Object({
		notes: Type.Array(
			Type.Object({
				title: Type.String({ minLength: 1, maxLength: 120 }),
				type: Type.Union(kinds.map((k) => Type.Literal(k))),
				body: Type.String({ minLength: 1, maxLength: 1500 }),
				tier: Type.Optional(
					Type.Union([Type.Literal("project"), Type.Literal("user"), Type.Literal("global")]),
				),
				importance: Type.Optional(
					Type.Integer({ minimum: 1, maximum: 5, description: IMPORTANCE_GUIDE }),
				),
				tags: Type.Optional(Type.Array(Type.String())),
				extra_tags: Type.Optional(Type.Array(Type.String())),
				supersedes: Type.Optional(Type.String()),
			}),
			{ maxItems: maxNotes },
		),
		used: Type.Optional(Type.Array(Type.String())),
	});
