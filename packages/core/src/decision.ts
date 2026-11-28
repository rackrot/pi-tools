import { randomUUID } from "node:crypto";
import { apiKey } from "./retrieval.ts";

/**
 * Optional System One model that answers yes/no (noul) questions about a state with a probability.
 * `typesafe` calls any endpoint that serves `/v1/systemone`; `laya` runs @receptron/laya locally.
 */
export interface DecisionConfig {
	enabled: boolean;
	provider: "typesafe" | "laya";
	baseUrl?: string;
	model: string;
	/** Name of the environment variable holding the API key. Never store keys in config. */
	apiKeyEnv?: string;
	/** Probability at or above which the caller acts on a yes. */
	threshold: number;
}

export const DEFAULT_DECISION: DecisionConfig = {
	enabled: false,
	provider: "typesafe",
	model: "jev-latest",
	threshold: 0.5,
};

export interface Decider {
	/** P(yes) for each question, keyed like `questions`. `instructions` is the question text or object. */
	ask(state: unknown, questions: Record<string, unknown>): Promise<Record<string, number>>;
	close?(): Promise<void>;
}

type Questions = Record<string, { type: "noul"; instructions: unknown }>;
type Answers = Record<string, { noul: number }>;

/** The shape of `@typesafe-ai/sdk` used here. The calling package imports and depends on it. */
export interface TypeSafeModule {
	TypeSafeClient: new (opts: {
		baseURL?: string;
		apiKey: string;
		compression: boolean;
	}) => { systemOne(req: unknown): Promise<{ answers?: Answers }> };
}
/** The shape of `@receptron/laya`, an optional peer of the calling package. */
export interface LayaModule {
	Laya: {
		load(): Promise<{
			systemOne(state: unknown, q: Questions): Promise<{ answers?: Answers }>;
			close(): Promise<void>;
		}>;
	};
}
export interface DecisionLoaders {
	typesafe: () => Promise<TypeSafeModule>;
	laya: () => Promise<LayaModule>;
}

const toQuestions = (q: Record<string, unknown>): Questions =>
	Object.fromEntries(
		Object.entries(q).map(([k, instructions]) => [k, { type: "noul" as const, instructions }]),
	);

function toProbs(answers: Answers | undefined, keys: string[]): Record<string, number> {
	return Object.fromEntries(
		keys.map((k) => {
			const noul = answers?.[k]?.noul;
			if (typeof noul !== "number") throw new Error(`decision model returned no answer for ${k}`);
			return [k, noul];
		}),
	);
}

/** Undefined when the decision model is disabled. */
export function createDecider(cfg: DecisionConfig, load: DecisionLoaders): Decider | undefined {
	if (!cfg.enabled) return;
	if (cfg.provider === "typesafe") {
		let client: Promise<InstanceType<TypeSafeModule["TypeSafeClient"]>> | undefined;
		return {
			async ask(state, questions) {
				// The SDK zstd-compresses bodies of 1 KB or more, which llama-swap can't read the model id from (404).
				// It throws without a key, but self-hosted servers ignore it: use a random one unless set.
				client ??= load.typesafe().then(
					(m) =>
						new m.TypeSafeClient({
							baseURL: cfg.baseUrl,
							apiKey: apiKey(cfg.apiKeyEnv) ?? process.env.TYPESAFE_API_KEY ?? randomUUID(),
							compression: false,
						}),
				);
				const r = await (await client).systemOne({
					model: cfg.model,
					state,
					questions: toQuestions(questions),
				});
				return toProbs(r.answers, Object.keys(questions));
			},
		};
	}
	let laya: ReturnType<LayaModule["Laya"]["load"]> | undefined;
	return {
		async ask(state, questions) {
			laya ??= load.laya().then((m) => m.Laya.load());
			const r = await (await laya).systemOne(state, toQuestions(questions));
			return toProbs(r.answers, Object.keys(questions));
		},
		async close() {
			await (await laya)?.close();
		},
	};
}

const obj = (v: unknown): Record<string, unknown> =>
	v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** The valid fields of one config block; later layers override earlier ones via `Object.assign`. */
export function parseDecision(raw: unknown): Partial<DecisionConfig> {
	const r = obj(raw);
	const out: Partial<DecisionConfig> = {};
	if (r.provider === "typesafe" || r.provider === "laya") out.provider = r.provider;
	for (const k of ["model", "baseUrl", "apiKeyEnv"] as const)
		if (typeof r[k] === "string" && r[k]) out[k] = r[k];
	if (typeof r.enabled === "boolean") out.enabled = r.enabled;
	if (typeof r.threshold === "number" && r.threshold >= 0 && r.threshold <= 1)
		out.threshold = r.threshold;
	return out;
}
