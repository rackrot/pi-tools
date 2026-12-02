import { existsSync, readFileSync } from "node:fs";
import { configPath, readConfigStrict, type Scope } from "./config.ts";
import { configIssues } from "./config-schema.ts";

/** The generated JSON Schema of the rackrot config, shipped with pi-core. */
export const SCHEMA_URL = new URL("../schema/rackrot-config.schema.json", import.meta.url);

/**
 * Checks the global and project config files against the schema, one `file: path: message` line
 * per problem. A file that is missing is skipped; one that does not parse is a problem. Advisory:
 * loading the config never depends on it.
 */
export function checkConfig(
	cwd: string,
	agentDir?: string,
): { files: string[]; problems: string[] } {
	const schema = JSON.parse(readFileSync(SCHEMA_URL, "utf8"));
	const files: string[] = [];
	const problems: string[] = [];
	for (const scope of ["global", "project"] as const satisfies Scope[]) {
		const path = configPath(scope, cwd, agentDir);
		if (!existsSync(path)) continue;
		files.push(path);
		try {
			const { data } = readConfigStrict(path);
			problems.push(...configIssues(schema, data, scope).map((i) => `${path}: ${i}`));
		} catch (e) {
			problems.push((e as Error).message);
		}
	}
	return { files, problems };
}
