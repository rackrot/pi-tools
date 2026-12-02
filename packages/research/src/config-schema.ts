import {
	type Fragment,
	globalOnly,
	obj,
	providerBlock,
	scheduleProps,
} from "@rackrot/pi-core/config-schema";
import { DEFAULT_EMBEDDING, DEFAULT_RERANKER } from "@rackrot/pi-core/retrieval";
import { Type } from "typebox";

export const researchSchema: Fragment = {
	research: globalOnly(
		obj(
			{
				email: Type.Optional(
					Type.String({
						format: "email",
						description:
							"Sent to ecosyste.ms in the User-Agent (`mailto:`) to join its higher rate limit; never sent to other hosts. Invalid addresses are ignored.",
					}),
				),
				check: Type.Optional(
					obj(scheduleProps, "When `pi-research check` runs, once its timer is installed."),
				),
				embedding: Type.Optional(
					providerBlock("Overrides `retrieval.embedding` for research", DEFAULT_EMBEDDING),
				),
				reranker: Type.Optional(
					providerBlock("Overrides `retrieval.reranker` for research", DEFAULT_RERANKER),
				),
			},
			"Recorded research: the registry email, the version-check schedule and the search models.",
		),
	),
};
