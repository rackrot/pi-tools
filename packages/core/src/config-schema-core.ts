import { Type } from "typebox";
import { decisionBlock, type Fragment, globalOnly, obj, providerBlock } from "./config-schema.ts";
import { DEFAULT_DECISION } from "./decision.ts";
import { DEFAULT_EMBEDDING, DEFAULT_RERANKER } from "./retrieval.ts";
import { RETRIEVAL_KEY } from "./retrieval-config.ts";

/** The keys read by pi-core itself: shared retrieval models, usage log, codebase memory. */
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
	toolNudge: obj(
		{
			enabled: Type.Optional(
				Type.Boolean({
					default: true,
					description:
						"Block the first bash call that only reads or writes a file and name the read, edit or write tool to use instead. Sending the same command again goes through.",
				}),
			),
		},
		"Steers models from bash file I/O to the built-in file tools.",
	),
};
