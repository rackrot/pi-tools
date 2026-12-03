import { existsSync, readFileSync } from "node:fs";
import { Value } from "typebox/value";
import { configPath, editConfig, readConfigStrict, type Scope } from "./config.ts";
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

/** `/a/b` as `["a", "b"]`, undoing JSON Pointer escapes. */
const pointer = (p: string) =>
	p
		.split("/")
		.slice(1)
		.map((k) => k.replaceAll("~1", "/").replaceAll("~0", "~"));

/** Paths of keys the schema does not know, such as settings a release removed (or typos). */
export function unknownKeys(schema: unknown, data: unknown): string[][] {
	return [...Value.Errors(schema as never, data)].flatMap((e) =>
		e.keyword === "additionalProperties"
			? ((e.params as { additionalProperties?: string[] }).additionalProperties ?? []).map((k) => [
					...pointer(e.instancePath),
					k,
				])
			: [],
	);
}

/**
 * The unknown keys of the global and project config files, as `file: /path` lines. With `apply`
 * they are deleted from the files, which keep their comments and other keys. A file that does not
 * parse is left alone and reported by `checkConfig`.
 */
export function migrateConfig(cwd: string, apply: boolean, agentDir?: string): string[] {
	const schema = JSON.parse(readFileSync(SCHEMA_URL, "utf8"));
	const out: string[] = [];
	for (const scope of ["global", "project"] as const satisfies Scope[]) {
		const path = configPath(scope, cwd, agentDir);
		if (!existsSync(path)) continue;
		let paths: string[][];
		try {
			paths = unknownKeys(schema, readConfigStrict(path).data);
		} catch {
			continue;
		}
		if (!paths.length) continue;
		out.push(...paths.map((p) => `${path}: /${p.join("/")}`));
		if (apply)
			editConfig(path, (data) => {
				for (const p of paths) {
					const parent = p
						.slice(0, -1)
						.reduce<unknown>(
							(d, k) =>
								d && typeof d === "object" ? (d as Record<string, unknown>)[k] : undefined,
							data,
						);
					if (parent && typeof parent === "object")
						delete (parent as Record<string, unknown>)[p[p.length - 1]];
				}
				return data;
			});
	}
	return out;
}
