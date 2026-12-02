import {
	decisionBlock,
	type Fragment,
	globalOnly,
	obj,
	posInt,
	providerBlock,
	record,
} from "@rackrot/pi-core/config-schema";
import { DEFAULT_DECISION } from "@rackrot/pi-core/decision";
import { DEFAULT_EMBEDDING, DEFAULT_RERANKER } from "@rackrot/pi-core/retrieval";
import { Type } from "typebox";
import { DEFAULT_LIMIT, DEFAULT_MODE, MODES, SETTINGS_KEY } from "./config.ts";

const mode = Type.Union(
	MODES.map((m) => Type.Literal(m)),
	{
		description:
			"`full`: the whole SKILL.md body in the system prompt. `description`: name, description and path (pi's default). `title`: name only. `hidden`: nothing; found only through `skill_search`.",
	},
);

export const skillIndexSchema: Fragment = {
	[SETTINGS_KEY]: obj(
		{
			default: Type.Optional(
				Type.Union(mode.anyOf, {
					default: DEFAULT_MODE,
					description: "Mode for skills with no entry in `skills`.",
				}),
			),
			skills: Type.Optional(
				record(
					"^.+$",
					mode,
					"Mode per skill: an exact name or a `*` glob. Exact names win, then the longest matching glob.",
				),
			),
			limit: posInt("Most results `skill_search` returns.", DEFAULT_LIMIT),
			embedding: Type.Optional(
				globalOnly(
					providerBlock("Overrides `retrieval.embedding` for skill search", DEFAULT_EMBEDDING),
				),
			),
			reranker: Type.Optional(
				globalOnly(
					providerBlock("Overrides `retrieval.reranker` for skill search", DEFAULT_RERANKER),
				),
			),
			decision: Type.Optional(globalOnly(decisionBlock(DEFAULT_DECISION))),
		},
		"How much of each skill the system prompt carries, and how skills are searched.",
	),
};
