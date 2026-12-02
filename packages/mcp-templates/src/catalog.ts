import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Json } from "@rackrot/pi-core/json";
import { isObject } from "@rackrot/pi-core/json";
import { schemaErrors } from "@rackrot/pi-core/schema";
import { Type } from "typebox";

export type Source = "builtin" | "global" | "project";

export interface Template {
	id: string;
	description: string;
	tags: string[];
	/** A pi mcp.json server entry. */
	entry: Json;
	requires?: string[];
	/** Env var names the entry references as `${NAME}`. */
	secrets?: string[];
	auth?: "oauth" | "env" | "none";
	source?: string;
	defaultScope?: "project" | "global";
}

export type LoadedTemplate = Template & { origin: Source };

export const NAME_RE = /^[A-Za-z0-9_-]+$/;
export const EXPOSURES = ["codemode", "deferred", "direct", "hidden"];

/** `${NAME}` references anywhere in a JSON value. */
export function envRefs(value: unknown): string[] {
	return [
		...new Set(
			[...JSON.stringify(value).matchAll(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g)].map((m) => m[1]),
		),
	];
}

const Names = Type.Record(Type.String(), Type.String());
const TemplateSchema = Type.Object(
	{
		id: Type.String({ pattern: NAME_RE.source, description: "letters, digits, _ or -" }),
		description: Type.String({ minLength: 1 }),
		tags: Type.Array(Type.String()),
		requires: Type.Optional(Type.Array(Type.String())),
		secrets: Type.Optional(Type.Array(Type.String())),
		auth: Type.Optional(
			Type.Union([Type.Literal("oauth"), Type.Literal("env"), Type.Literal("none")]),
		),
		defaultScope: Type.Optional(Type.Union([Type.Literal("project"), Type.Literal("global")])),
		entry: Type.Object(
			{
				command: Type.Optional(Type.String()),
				url: Type.Optional(Type.String()),
				args: Type.Optional(Type.Array(Type.String())),
				env: Type.Optional(Names),
				headers: Type.Optional(Names),
				exposure: Type.Optional(Type.Union(EXPOSURES.map((e) => Type.Literal(e)))),
			},
			{ additionalProperties: true },
		),
	},
	{ additionalProperties: true },
);

/** Returns the problems with a raw template; empty when it is valid. */
export function validateTemplate(raw: unknown): string[] {
	if (!isObject(raw)) return ["not an object"];
	const errs = schemaErrors(TemplateSchema, raw);
	const { entry, secrets } = raw as unknown as Template;
	if (errs.length || !entry) return errs;
	if (Number("command" in entry) + Number("url" in entry) !== 1)
		errs.push("entry needs exactly one of command or url");
	if (entry.type === "sse") errs.push("legacy SSE is not supported by pi");
	if (!errs.length) {
		const declared = secrets ?? [];
		const missing = envRefs(entry).filter((r) => !declared.includes(r));
		if (missing.length) errs.push(`entry references undeclared secrets: ${missing.join(", ")}`);
	}
	return errs;
}

export const builtinFile = new URL("../data/templates.json", import.meta.url);

export interface UserTemplateDirs {
	global: string;
	project: string;
}

export function templateDirs(cwd: string, agentDir: string): UserTemplateDirs {
	return {
		global: join(agentDir, "rackrot", "mcp-templates"),
		project: join(cwd, ".pi", "mcp-templates"),
	};
}

function readFileTemplates(
	path: string,
	origin: Source,
	out: LoadedTemplate[],
	problems: string[],
) {
	let data: unknown;
	try {
		data = JSON.parse(readFileSync(path, "utf8"));
	} catch (e) {
		problems.push(`${path}: ${(e as Error).message}`);
		return;
	}
	for (const [i, raw] of (Array.isArray(data) ? data : [data]).entries()) {
		const errs = validateTemplate(raw);
		if (errs.length)
			problems.push(`${path}${Array.isArray(data) ? `[${i}]` : ""}: ${errs.join("; ")}`);
		else out.push({ ...(raw as Template), origin });
	}
}

/** Builtin < global user < project user; a later source replaces an earlier template with the same id. */
export function loadCatalog(
	cwd: string,
	agentDir: string,
): { templates: LoadedTemplate[]; problems: string[] } {
	const dirs = templateDirs(cwd, agentDir);
	const all: LoadedTemplate[] = [];
	const problems: string[] = [];
	readFileTemplates(fileURLToPath(builtinFile), "builtin", all, problems);
	for (const origin of ["global", "project"] as const) {
		const dir = dirs[origin];
		if (!existsSync(dir)) continue;
		for (const f of readdirSync(dir)
			.filter((f) => f.endsWith(".json"))
			.sort())
			readFileTemplates(join(dir, f), origin, all, problems);
	}
	const byId = new Map(all.map((t) => [t.id, t]));
	return { templates: [...byId.values()].sort((a, b) => a.id.localeCompare(b.id)), problems };
}
