import { Type } from "typebox";
import {
	decisionBlock,
	type Fragment,
	globalOnly,
	obj,
	providerBlock,
	record,
} from "./config-schema.ts";
import { DEFAULT_DECISION } from "./decision.ts";
import { DEFAULT_EMBEDDING, DEFAULT_RERANKER } from "./retrieval.ts";
import { RETRIEVAL_KEY } from "./retrieval-config.ts";

const MODEL = "^[^/\\s]+/\\S+$";

/** The keys read by pi-core itself: shared retrieval models, model aliases, usage log, codebase memory. */
export const coreSchema: Fragment = {
	[RETRIEVAL_KEY]: globalOnly(
		obj(
			{
				embedding: Type.Optional(providerBlock("The embedding model", DEFAULT_EMBEDDING)),
				reranker: Type.Optional(providerBlock("The reranker model", DEFAULT_RERANKER)),
				decision: Type.Optional(decisionBlock(DEFAULT_DECISION)),
			},
			"Models every search stack uses (skill-index, memory, research). Each package can override a field in its own block. Defaults: ONNX bge-small embedding, ONNX bge-reranker-base, decision model off.",
		),
	),
	modelAliases: record(
		"^[^/\\s]+$",
		Type.Array(Type.String({ pattern: MODEL }), { minItems: 1 }),
		"Alias name to an ordered list of `provider/model`. The first usable entry serves a request; when one runs out of usage the next takes over. Use as `alias/<name>`.",
	),
	modelAliasAccounts: record(
		"^[^/\\s]+$",
		obj(
			{
				from: Type.String({ description: "Provider whose models are copied." }),
				apiKey: Type.String({ description: "API key literal, `$ENV_VAR` or `!command`." }),
			},
			"A provider cloned under a new name with its own key.",
		),
		"Extra accounts of a provider, so one provider can sit in an alias list more than once.",
	),
	modelAliasCooldownMinutes: Type.Number({
		default: 60,
		description: "Minutes an alias entry stays out of use after it reports no usage left.",
	}),
	usage: obj(
		{
			enabled: Type.Optional(
				Type.Boolean({
					default: true,
					description: "Record tool, skill, agent and command usage in a local sqlite file.",
				}),
			),
		},
		"The local usage log behind `/usage`.",
	),
	codebaseMemory: obj(
		{
			enabled: Type.Optional(
				Type.Boolean({
					default: true,
					description:
						"Start the codebase-memory daemon and index the project at session start (no-op when the CLI is not installed).",
				}),
			),
		},
		"Integration with the codebase-memory-mcp CLI.",
	),
};
