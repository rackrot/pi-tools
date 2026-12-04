import { type TObject, type TProperties, type TSchema, Type } from "typebox";
import Value from "typebox/value";
import { THINKING } from "./model-call.ts";

/**
 * Building blocks for the JSON Schema of the rackrot config (`schema/rackrot-config.schema.json`).
 * Each package describes its own top-level keys as a fragment next to the parser that reads them;
 * `scripts/build-config-schema.ts` composes the fragments. The schema documents and checks the
 * config; the hand-written parsers stay what loads it.
 */

/** Marks a schema node that only the global config layer can set; the project layer ignores it. */
export const GLOBAL_ONLY = "x-global-only";

/** An object that rejects keys it does not list, so a typo is an error at any depth. */
export const obj = <T extends TProperties>(props: T, description: string): TObject<T> =>
	Type.Object(props, { additionalProperties: false, description });

/** A map with keys matching `keys`; other keys are errors. */
export const record = <V extends TSchema>(keys: string, value: V, description: string) =>
	Type.Record(Type.String({ pattern: keys }), value, {
		additionalProperties: false,
		description,
	});

/** Sets the schema node's `x-global-only` flag and says so in its description. */
export function globalOnly<T extends TSchema>(schema: T): T {
	const description = `${(schema as { description?: string }).description ?? ""} Global config only: the project layer is ignored.`;
	return { ...schema, [GLOBAL_ONLY]: true, description: description.trim() };
}

const MODEL = "^[^/\\s]+/\\S+$";

/** `provider/model` as a string, or an object with a thinking level. */
export const ModelRef = Type.Union(
	[
		Type.String({ pattern: MODEL }),
		obj(
			{
				model: Type.Optional(Type.String({ pattern: MODEL, description: "`provider/model`." })),
				id: Type.Optional(
					Type.String({ pattern: MODEL, description: "Used when `model` is not set." }),
				),
				thinking: Type.Optional(Type.Union(THINKING.map((t) => Type.Literal(t)))),
			},
			"A model with its own thinking level.",
		),
	],
	{
		description:
			'A concrete model as `"provider/model"` (an alias entry is not accepted where it says so), or `{ "model", "thinking" }`.',
	},
);

export const Thinking = Type.Union(
	THINKING.map((t) => Type.Literal(t)),
	{ description: "Thinking level." },
);

/** The provider block of an embedding or reranker model. */
export const providerBlock = (what: string, defaults: { provider?: string; model?: string }) =>
	obj(
		{
			provider: Type.Optional(
				Type.Union([Type.Literal("onnx"), Type.Literal("http"), Type.Literal("none")], {
					default: defaults.provider,
					description:
						"`onnx` runs locally, `http` calls an OpenAI/Cohere-style endpoint, `none` turns it off.",
				}),
			),
			model: Type.Optional(
				Type.String({ default: defaults.model, description: "Model name or Hugging Face id." }),
			),
			baseUrl: Type.Optional(Type.String({ description: "Endpoint; required for `http`." })),
			apiKeyEnv: Type.Optional(
				Type.String({
					description:
						"Name of the environment variable holding the key; keys are never stored here.",
				}),
			),
			asymmetric: Type.Optional(
				Type.Boolean({
					description:
						"Embedding only. Send `input_type` query or passage, for models that embed queries and documents differently (NVIDIA nemotron). Needs a Bifrost gateway or an endpoint that accepts `input_type`.",
				}),
			),
		},
		`${what}. Fields left out keep the value below them in the resolution order.`,
	);

/** The System One decision model block. */
export const decisionBlock = (
	defaults: { enabled?: boolean; provider?: string; model?: string; threshold?: number },
	extra: TProperties = {},
) =>
	obj(
		{
			enabled: Type.Optional(Type.Boolean({ default: defaults.enabled })),
			provider: Type.Optional(
				Type.Union([Type.Literal("typesafe"), Type.Literal("laya")], {
					default: defaults.provider,
					description: "`typesafe` for any `/v1/systemone` endpoint, `laya` for local ONNX.",
				}),
			),
			baseUrl: Type.Optional(Type.String()),
			model: Type.Optional(Type.String({ default: defaults.model })),
			apiKeyEnv: Type.Optional(
				Type.String({ description: "Name of the environment variable holding the key." }),
			),
			threshold: Type.Optional(
				Type.Number({
					minimum: 0,
					maximum: 1,
					default: defaults.threshold,
					description: "Probability at or above which a yes is acted on.",
				}),
			),
			...extra,
		},
		"A yes/no decision model.",
	);

/** The `schedule*` keys read by `parseSchedule`. */
export const scheduleProps = {
	schedule: Type.Optional(
		Type.Union(
			["manual", "daily", "weekly", "monthly"].map((v) => Type.Literal(v)),
			{
				default: "manual",
				description: "How often the job runs once its timer is installed.",
			},
		),
	),
	scheduleTime: Type.Optional(
		Type.String({
			pattern: "^([01]\\d|2[0-3]):[0-5]\\d$",
			default: "03:00",
			description: "Local HH:MM.",
		}),
	),
	scheduleDay: Type.Optional(
		Type.Union(
			["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((v) => Type.Literal(v)),
			{
				default: "mon",
				description: "Weekday of a weekly run.",
			},
		),
	),
	scheduleDayOfMonth: Type.Optional(
		Type.Integer({ minimum: 1, maximum: 28, default: 1, description: "Day of a monthly run." }),
	),
};

/** A positive whole number. */
export const posInt = (description: string, def?: number) =>
	Type.Optional(Type.Integer({ minimum: 1, default: def, description }));

/** Top-level key to schema, as one package contributes it. */
export type Fragment = Record<string, TSchema>;

/** The whole config file. Top-level keys not listed are allowed until `strict`. */
export function buildSchema(fragments: Fragment[], strict: boolean) {
	const props: TProperties = { $schema: Type.Optional(Type.String()) };
	for (const f of fragments) for (const [k, v] of Object.entries(f)) props[k] = Type.Optional(v);
	return {
		$schema: "http://json-schema.org/draft-07/schema#",
		title: "rackrot config",
		description:
			"Config of the @rackrot pi packages: `<agentDir>/rackrot/config.json(c)` (global) and `.pi/rackrot.json(c)` (project, which wins unless a setting is global only).",
		...Type.Object(props, { additionalProperties: !strict }),
	};
}

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);

/** Dotted paths of the schema nodes flagged `x-global-only`. Maps are not entered. */
export function globalOnlyPaths(schema: unknown, prefix: string[] = []): string[][] {
	if (!isObj(schema)) return [];
	if (schema[GLOBAL_ONLY] === true) return [prefix];
	const props = isObj(schema.properties) ? schema.properties : {};
	return Object.entries(props).flatMap(([k, s]) => globalOnlyPaths(s, [...prefix, k]));
}

const at = (data: unknown, path: string[]) =>
	path.reduce<unknown>((d, k) => (isObj(d) ? d[k] : undefined), data);

/**
 * Problems in one config file, one `path: message` line each. In the project layer a value at a
 * global-only path is also a problem, because it is silently ignored.
 */
export function configIssues(
	schema: unknown,
	data: unknown,
	layer: "global" | "project",
): string[] {
	// An unknown key is reported once, at the key; typebox adds a second "schema is false" error for it.
	const out = [...Value.Errors(schema as TSchema, data)].flatMap((e) => {
		if (e.keyword === "boolean") return [];
		if (e.keyword === "additionalProperties")
			return ((e.params as { additionalProperties?: string[] }).additionalProperties ?? []).map(
				(k) => `${e.instancePath}/${k}: unknown key`,
			);
		return [`${e.instancePath || "/"}: ${e.message}`];
	});
	if (layer === "project")
		for (const p of globalOnlyPaths(schema))
			if (at(data, p) !== undefined) out.push(`/${p.join("/")}: global config only; ignored here`);
	return out;
}

/** Every `default` in the schema as `[path, value]`, so a test can compare them with what a parser resolves. */
export function defaultLeaves(schema: unknown, prefix: string[] = []): [string[], unknown][] {
	if (!isObj(schema)) return [];
	if (schema.default !== undefined) return [[prefix, schema.default]];
	const props = isObj(schema.properties) ? schema.properties : {};
	return Object.entries(props).flatMap(([k, s]) => defaultLeaves(s, [...prefix, k]));
}

/** Defaults in `schema` that `resolved` (a parser's output for an empty config) does not hold; empty when they agree. */
export function defaultMismatches(schema: unknown, resolved: unknown): string[] {
	return defaultLeaves(schema).flatMap(([path, want]) => {
		const got = path.reduce<unknown>((o, k) => (isObj(o) ? o[k] : undefined), resolved);
		return JSON.stringify(got) === JSON.stringify(want)
			? []
			: [
					`${path.join(".")}: schema says ${JSON.stringify(want)}, parser gives ${JSON.stringify(got)}`,
				];
	});
}
