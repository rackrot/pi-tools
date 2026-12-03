#!/usr/bin/env node
// Composes every package's config fragment into packages/core/schema/rackrot-config.schema.json.
// `--check` exits 1 when the committed file is out of date.
import { readFileSync, writeFileSync } from "node:fs";
import { agentsSchema } from "../packages/agents/src/config-schema.ts";
import { bifrostSchema } from "../packages/bifrost/src/config-schema.ts";
import { buildSchema, type Fragment } from "../packages/core/src/config-schema.ts";
import { coreSchema } from "../packages/core/src/config-schema-core.ts";
import { councilSchema } from "../packages/council/src/config-schema.ts";
import { forgejoMcpSchema } from "../packages/forgejo-mcp/src/config-schema.ts";
import { jjSchema } from "../packages/jj/src/config-schema.ts";
import { memorySchema } from "../packages/memory/src/config-schema.ts";
import { researchSchema } from "../packages/research/src/config-schema.ts";
import { skillIndexSchema } from "../packages/skill-index/src/config-schema.ts";
import { wikiSchema } from "../packages/wiki/src/config-schema.ts";

/** Add a package's fragment here when it gets one. */
export const FRAGMENTS: Fragment[] = [
	coreSchema,
	memorySchema,
	skillIndexSchema,
	wikiSchema,
	researchSchema,
	councilSchema,
	forgejoMcpSchema,
	agentsSchema,
	jjSchema,
	bifrostSchema,
];
/** True once every package has a fragment, so unknown top-level keys are typos. */
export const STRICT = true;

const FILE = new URL("../packages/core/schema/rackrot-config.schema.json", import.meta.url);
export const render = () => `${JSON.stringify(buildSchema(FRAGMENTS, STRICT), null, "\t")}\n`;

if (process.argv[1] === new URL(import.meta.url).pathname) {
	if (process.argv.includes("--check")) {
		if (readFileSync(FILE, "utf8") !== render()) {
			console.error("config schema is out of date: run `node scripts/build-config-schema.ts`");
			process.exit(1);
		}
	} else writeFileSync(FILE, render());
}
