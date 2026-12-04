import { configPath, readConfig } from "./config.ts";
import { DEFAULT_DECISION, type DecisionConfig, parseDecision } from "./decision.ts";
import { DEFAULT_EMBEDDING, DEFAULT_RERANKER, type ModelProviderConfig } from "./retrieval.ts";

/** Top-level config key of the shared embedding, reranker and decision settings. */
export const RETRIEVAL_KEY = "retrieval";

/** The models a search stack uses. One set is shared by every package; each can override it. */
export interface RetrievalConfig {
	embedding: ModelProviderConfig;
	reranker: ModelProviderConfig;
	decision: DecisionConfig;
}

export const DEFAULT_RETRIEVAL: RetrievalConfig = {
	embedding: DEFAULT_EMBEDDING,
	reranker: DEFAULT_RERANKER,
	decision: DEFAULT_DECISION,
};

const isObj = (v: unknown): v is Record<string, unknown> =>
	!!v && typeof v === "object" && !Array.isArray(v);

/** The valid fields of one embedding or reranker block; anything else is dropped. */
export function parseProviderBlock(raw: unknown): Partial<ModelProviderConfig> {
	const r = isObj(raw) ? raw : {};
	const out: Partial<ModelProviderConfig> = {};
	if (r.provider === "onnx" || r.provider === "http" || r.provider === "none")
		out.provider = r.provider;
	for (const k of ["model", "baseUrl", "apiKeyEnv"] as const)
		if (typeof r[k] === "string" && r[k]) out[k] = r[k];
	if (typeof r.asymmetric === "boolean") out.asymmetric = r.asymmetric;
	return out;
}

/**
 * The core defaults with each layer laid over them, later layers winning field by field. A layer is
 * any object that may hold `embedding`, `reranker` and `decision` blocks, such as the shared
 * `retrieval` config or a package's own config block. Invalid fields are ignored.
 */
export function resolveRetrieval(...layers: unknown[]): RetrievalConfig {
	const cfg: RetrievalConfig = {
		embedding: { ...DEFAULT_EMBEDDING },
		reranker: { ...DEFAULT_RERANKER },
		decision: { ...DEFAULT_DECISION },
	};
	for (const l of layers) {
		if (!isObj(l)) continue;
		Object.assign(cfg.embedding, parseProviderBlock(l.embedding));
		Object.assign(cfg.reranker, parseProviderBlock(l.reranker));
		Object.assign(cfg.decision, parseDecision(l.decision));
	}
	return cfg;
}

/**
 * The shared `retrieval` block, from the global layer only: a block names endpoints that receive
 * text and the environment variable whose key is sent to them, so a checked-in project config must
 * not be able to set it.
 */
export function sharedRetrieval(cwd: string, agentDir?: string): unknown {
	return readConfig(configPath("global", cwd, agentDir))[RETRIEVAL_KEY];
}

const provider = (name: "embedding" | "reranker", what: string) => [
	{
		path: [RETRIEVAL_KEY, name, "provider"],
		label: `${what} provider`,
		description: `onnx runs locally, http calls an OpenAI/Cohere-style endpoint, none turns it off. Shared by every package unless it overrides it. Global config only.`,
		kind: "enum" as const,
		values: ["onnx", "http", "none"],
	},
	{ path: [RETRIEVAL_KEY, name, "model"], label: `${what} model`, kind: "text" as const },
	{
		path: [RETRIEVAL_KEY, name, "baseUrl"],
		label: `${what} base URL`,
		description: "Required for the http provider.",
		kind: "text" as const,
	},
	{
		path: [RETRIEVAL_KEY, name, "apiKeyEnv"],
		label: `${what} API key variable`,
		description: "Name of the environment variable holding the key; keys are never stored here.",
		kind: "text" as const,
	},
];

/** The `/rackrot-config` section for the shared models. */
export const retrievalSection = {
	id: "retrieval",
	label: "Retrieval models",
	example: {
		[RETRIEVAL_KEY]: {
			embedding: DEFAULT_EMBEDDING,
			reranker: DEFAULT_RERANKER,
			decision: DEFAULT_DECISION,
		},
	},
	fields: [
		...provider("embedding", "Embedding"),
		{
			path: [RETRIEVAL_KEY, "embedding", "asymmetric"],
			label: "Embedding query/document types",
			description:
				"Send input_type query or passage, for models that embed the two differently (NVIDIA nemotron). Changing it needs a re-embed.",
			kind: "boolean" as const,
		},
		...provider("reranker", "Reranker"),
		{
			path: [RETRIEVAL_KEY, "decision", "enabled"],
			label: "Decision model",
			description:
				"A System One model that answers yes/no questions about search results (default off).",
			kind: "boolean" as const,
		},
		{
			path: [RETRIEVAL_KEY, "decision", "provider"],
			label: "Decision provider",
			kind: "enum" as const,
			values: ["typesafe", "laya"],
		},
		{
			path: [RETRIEVAL_KEY, "decision", "baseUrl"],
			label: "Decision base URL",
			kind: "text" as const,
		},
		{
			path: [RETRIEVAL_KEY, "decision", "model"],
			label: "Decision model name",
			kind: "text" as const,
		},
		{
			path: [RETRIEVAL_KEY, "decision", "apiKeyEnv"],
			label: "Decision API key variable",
			kind: "text" as const,
		},
		{
			path: [RETRIEVAL_KEY, "decision", "threshold"],
			label: "Decision threshold",
			description: "Probability from 0 to 1 at or above which a yes is acted on.",
			kind: "number" as const,
		},
	],
};
