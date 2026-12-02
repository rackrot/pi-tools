import { type Static, Type } from "typebox";

/** `.pi-wiki/state.json`. */
export const State = Type.Object({
	version: Type.Literal(1),
	processed: Type.Record(
		Type.String(),
		Type.Object({ hash: Type.String(), at: Type.String(), pages: Type.Array(Type.String()) }),
	),
	pending: Type.Optional(
		Type.Object({
			session: Type.String(),
			hash: Type.String(),
			at: Type.String(),
			actions: Type.Record(
				Type.String(),
				Type.Union([Type.Literal("Creation"), Type.Literal("Update")]),
			),
		}),
	),
});

export type State = Static<typeof State>;

/** `.pi-wiki/queue.json`. */
export const Queue = Type.Array(
	Type.Object({
		id: Type.String(),
		file: Type.Optional(Type.String()),
		/** Host that wrote `file`; the path means nothing on another machine. */
		host: Type.Optional(Type.String()),
		cwd: Type.String(),
		at: Type.String(),
	}),
);

export type QueueItem = Static<typeof Queue>[number];

/** `.pi-wiki/failed.json`. */
export const Failed = Type.Record(
	Type.String(),
	Type.Object({ at: Type.String(), reasons: Type.Array(Type.String()) }),
);

/** What the ingest model answers with: the pages this session justifies (see `PageUpsert`). */
export const IngestReply = Type.Object({
	pages: Type.Array(
		Type.Object({
			path: Type.String({
				description: "sources/<slug>.md, topics/<slug>.md or entities/<slug>.md",
			}),
			type: Type.Union([Type.Literal("source"), Type.Literal("topic"), Type.Literal("entity")]),
			title: Type.String({ minLength: 1 }),
			description: Type.String({ minLength: 1 }),
			tags: Type.Array(Type.String()),
			body: Type.String({ minLength: 1 }),
			sources: Type.Array(
				Type.Object({
					id: Type.String({ minLength: 1 }),
					resource: Type.String({ minLength: 1 }),
					title: Type.Optional(Type.String()),
				}),
			),
			confidence: Type.Union([Type.Literal("high"), Type.Literal("medium"), Type.Literal("low")]),
			supersedes: Type.Optional(Type.Array(Type.String())),
		}),
	),
});
