import {
	type Fragment,
	globalOnly,
	ModelRef,
	obj,
	posInt,
	scheduleProps,
} from "@rackrot/pi-core/config-schema";
import { Type } from "typebox";

export const wikiSchema: Fragment = {
	wiki: obj(
		{
			enabled: Type.Optional(
				Type.Boolean({ default: false, description: "Ingest finished sessions into the wiki." }),
			),
			name: Type.Optional(
				globalOnly(
					Type.String({
						pattern: "^[^\\\\/.][^\\\\/]*$",
						default: "Wiki",
						description:
							"Folder name under the memory root: one segment, no separators, no leading dot, and not the memory agent folder.",
					}),
				),
			),
			model: Type.Optional(
				Type.Union(ModelRef.anyOf, {
					description:
						"Concrete `provider/model` that writes pages. No default and no fallback to the session model; an `alias/...` entry is ignored.",
				}),
			),
			maxPagesPerIngest: posInt("Pages written per ingest, at most.", 10),
			maxCharsPerRun: posInt(
				"Transcript characters ingested per drain; the rest stays queued.",
				120000,
			),
			...scheduleProps,
		},
		"The LLM wiki built from finished sessions, next to the memory vault's agent folder.",
	),
};
