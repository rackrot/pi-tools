import { existsSync, readFileSync } from "node:fs";
import { type Static, type TSchema, Type } from "typebox";
import Value from "typebox/value";

/** `path: message` lines for what is wrong with `value` under `schema`; empty when it conforms. */
export const schemaErrors = (schema: TSchema, value: unknown): string[] =>
	[...Value.Errors(schema, value)].map((e) => `${e.instancePath || "/"}: ${e.message}`);

/**
 * Reads a JSON file that must match `schema`. A missing file is `undefined`; an unreadable,
 * malformed or non-matching one throws, so callers decide whether that is fatal or falls back.
 */
export function readJsonFile<S extends TSchema>(path: string, schema: S): Static<S> | undefined {
	if (!existsSync(path)) return undefined;
	let data: unknown;
	try {
		data = JSON.parse(readFileSync(path, "utf8"));
	} catch (e) {
		throw new Error(`${path}: ${(e as Error).message}`);
	}
	const errors = schemaErrors(schema, data);
	if (errors.length) throw new Error(`${path}: ${errors.join("; ")}`);
	return data as Static<S>;
}

/** A lease file (`lease.json`): who holds it, and when it last said so. */
export const Lease = Type.Object({ holder: Type.String(), ts: Type.Number() });
