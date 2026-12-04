import { existsSync } from "node:fs";
import { join } from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";

/** `onnx` runs locally, `http` calls an OpenAI-style `/embeddings` or Cohere/Jina-style `/rerank` endpoint. */
export interface ModelProviderConfig {
	provider: "onnx" | "http" | "none";
	model: string;
	/** Required for `http`. */
	baseUrl?: string;
	/** Name of the environment variable holding the API key. Never store keys in config. */
	apiKeyEnv?: string;
	/**
	 * Embedding only. For models that embed a query differently from a document (NVIDIA nemotron,
	 * nv-embedqa): sends `input_type` `query` or `passage`, and the Bifrost header that lets the gateway forward it.
	 */
	asymmetric?: boolean;
}

export const DEFAULT_EMBEDDING: ModelProviderConfig = {
	provider: "onnx",
	model: "Xenova/bge-small-en-v1.5",
};
export const DEFAULT_RERANKER: ModelProviderConfig = {
	provider: "onnx",
	model: "Xenova/bge-reranker-base",
};

const modelCacheDir = () => join(getAgentDir(), "rackrot", "models");

/** The `onnx` models among `cfgs` that are not in the local cache yet; first use downloads them from Hugging Face. */
export const missingModels = (cfgs: (ModelProviderConfig | undefined)[]): string[] =>
	cfgs.flatMap((c) =>
		c?.provider === "onnx" && !existsSync(join(modelCacheDir(), c.model)) ? [c.model] : [],
	);

export interface Embedder {
	/** Identifies provider and model; stored with each vector so a change re-embeds. */
	id: string;
	/** One normalised vector per text. `kind` says whether the texts are search queries or stored documents. */
	embed(texts: string[], kind?: "query" | "document"): Promise<number[][]>;
}

export interface Reranker {
	/** One relevance score per document, higher is better. */
	rerank(query: string, docs: string[]): Promise<number[]>;
}

export const apiKey = (env?: string) => (env ? process.env[env] : undefined);

async function post<T>(
	url: string,
	body: unknown,
	key?: string,
	extraHeaders: Record<string, string> = {},
): Promise<T> {
	const res = await fetch(url, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			...(key ? { authorization: `Bearer ${key}` } : {}),
			...extraHeaders,
		},
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(30_000),
	});
	if (!res.ok) throw new Error(`${url}: ${res.status} ${await res.text().catch(() => "")}`);
	return (await res.json()) as T;
}

const join1 = (base: string, path: string) => `${base.replace(/\/+$/, "")}${path}`;

type Transformers = typeof import("@huggingface/transformers");
/**
 * Imports `@huggingface/transformers`. The calling package passes `() => import("@huggingface/transformers")`
 * and lists it as its own dependency: it brings several hundred MB of ONNX runtime, which packages
 * that only use the rest of pi-core should not have to install.
 */
export type TransformersLoader = () => Promise<Transformers>;

let transformers: Promise<Transformers> | undefined;
/** Loads @huggingface/transformers once and points its model cache under the rackrot directory. */
function hf(load: TransformersLoader) {
	transformers ??= load().then((m) => {
		m.env.cacheDir = modelCacheDir();
		return m;
	});
	return transformers;
}

/** `load` is only called for the `onnx` provider, on first use. */
export function createEmbedder(
	cfg: ModelProviderConfig,
	load: TransformersLoader,
): Embedder | undefined {
	if (cfg.provider === "none") return;
	const id = `${cfg.provider}:${cfg.model}${cfg.asymmetric ? "+typed" : ""}`;
	if (cfg.provider === "http") {
		if (!cfg.baseUrl) return;
		const url = join1(cfg.baseUrl, "/embeddings");
		return {
			id,
			async embed(texts, kind) {
				const r = await post<{ data: { index: number; embedding: number[] }[] }>(
					url,
					{
						model: cfg.model,
						input: texts,
						...(cfg.asymmetric && { input_type: kind === "query" ? "query" : "passage" }),
					},
					apiKey(cfg.apiKeyEnv),
					cfg.asymmetric ? { "x-bf-passthrough-extra-params": "true" } : {},
				);
				return r.data.sort((a, b) => a.index - b.index).map((d) => normalise(d.embedding));
			},
		};
	}
	let extractor: Promise<(t: string[], o: object) => Promise<{ tolist(): number[][] }>> | undefined;
	return {
		id,
		async embed(texts) {
			extractor ??= hf(load).then(
				(m) => m.pipeline("feature-extraction", cfg.model, { dtype: "q8" }) as never,
			);
			// CLS pooling suits the default bge models; it is not configurable yet.
			const out = await (await extractor)(texts, { pooling: "cls", normalize: true });
			return out.tolist();
		},
	};
}

const normalise = (v: number[]) => {
	const n = Math.hypot(...v) || 1;
	return v.map((x) => x / n);
};

/** `load` is only called for the `onnx` provider, on first use. */
export function createReranker(
	cfg: ModelProviderConfig,
	load: TransformersLoader,
): Reranker | undefined {
	if (cfg.provider === "none") return;
	if (cfg.provider === "http") {
		if (!cfg.baseUrl) return;
		const url = join1(cfg.baseUrl, "/rerank");
		return {
			async rerank(query, docs) {
				const r = await post<{ results: { index: number; relevance_score: number }[] }>(
					url,
					{ model: cfg.model, query, documents: docs, top_n: docs.length },
					apiKey(cfg.apiKeyEnv),
				);
				const scores = new Array<number>(docs.length).fill(Number.NEGATIVE_INFINITY);
				for (const x of r.results) scores[x.index] = x.relevance_score;
				return scores;
			},
		};
	}
	let loaded:
		| Promise<{
				tokenizer: (q: string[], o: object) => unknown;
				model: (i: unknown) => Promise<{ logits: { data: ArrayLike<number> } }>;
		  }>
		| undefined;
	return {
		async rerank(query, docs) {
			loaded ??= hf(load).then(async (m) => ({
				tokenizer: (await m.AutoTokenizer.from_pretrained(cfg.model)) as never,
				model: (await m.AutoModelForSequenceClassification.from_pretrained(cfg.model, {
					dtype: "q8",
				})) as never,
			}));
			const { tokenizer, model } = await loaded;
			const inputs = tokenizer(new Array(docs.length).fill(query), {
				text_pair: docs,
				padding: true,
				truncation: true,
				max_length: 512,
			});
			return Array.from((await model(inputs)).logits.data);
		},
	};
}

const STOP = new Set([
	"a",
	"an",
	"and",
	"are",
	"as",
	"at",
	"be",
	"by",
	"for",
	"from",
	"in",
	"is",
	"it",
	"of",
	"on",
	"or",
	"that",
	"the",
	"this",
	"to",
	"use",
	"when",
	"with",
]);

const RRF_K = 60;

/** Words of the query as an FTS5 OR query; each word is quoted so punctuation cannot break the syntax. */
export function ftsQuery(query: string): string {
	const words = query
		.toLowerCase()
		.split(/[^\p{L}\p{N}]+/u)
		.filter((w) => w && !STOP.has(w));
	return [...new Set(words)].map((w) => `"${w}"`).join(" OR ");
}

/** Reciprocal rank fusion of ranked lists; ties break by `tieBreak`. */
export function fuse<T extends { id: number | string }>(
	lists: T[][],
	tieBreak: (a: T, b: T) => number = () => 0,
): T[] {
	const score = new Map<T["id"], number>();
	const byId = new Map<T["id"], T>();
	for (const list of lists)
		list.forEach((s, rank) => {
			byId.set(s.id, s);
			score.set(s.id, (score.get(s.id) ?? 0) + 1 / (RRF_K + rank + 1));
		});
	return [...byId.values()].sort(
		(a, b) => (score.get(b.id) ?? 0) - (score.get(a.id) ?? 0) || tieBreak(a, b),
	);
}

export const toBlob = (v: number[]) => Buffer.from(new Float32Array(v).buffer);
export const fromBlob = (b: Uint8Array) =>
	new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);

/** Ids of the `limit` rows whose stored vector has the highest dot product with `query`, best first. */
export function nearestIds(
	rows: { id: number; embedding: Uint8Array }[],
	query: number[],
	limit: number,
): number[] {
	const scored = rows.map((r) => {
		const v = fromBlob(r.embedding);
		let dot = 0;
		for (let i = 0; i < v.length; i++) dot += v[i] * query[i];
		return { id: r.id, dot };
	});
	scored.sort((a, b) => b.dot - a.dot);
	return scored.slice(0, limit).map((s) => s.id);
}

export interface HybridRankOptions<T extends { id: number | string }> {
	query: string;
	/** Keyword matches, best first. */
	bm25: () => T[];
	/** Vector matches for the query vector, best first. Skipped without an `embedder`. */
	nearest?: (query: number[]) => T[];
	embedder?: Embedder;
	reranker?: Reranker;
	/** The text the reranker sees for an item. */
	text: (item: T) => string;
	/** Fused candidates sent to the reranker. */
	pool?: number;
	tieBreak?: (a: T, b: T) => number;
}

/**
 * BM25 and vector search fused by reciprocal rank, then reranked when a reranker is given. A stage
 * that throws is skipped and named in `errors`, so a search always answers from what still works.
 */
export async function hybridRank<T extends { id: number | string }>(
	o: HybridRankOptions<T>,
): Promise<{ items: T[]; errors: string[] }> {
	const errors: string[] = [];
	const lists = [o.bm25()];
	if (o.embedder && o.nearest) {
		try {
			const [q] = await o.embedder.embed([o.query], "query");
			lists.push(o.nearest(q));
		} catch (e) {
			errors.push(`embedding: ${(e as Error).message}`);
		}
	}
	let items = fuse(lists, o.tieBreak).slice(0, o.pool ?? 20);
	if (o.reranker && items.length > 1) {
		try {
			const scores = await o.reranker.rerank(o.query, items.map(o.text));
			items = items
				.map((item, i) => ({ item, score: scores[i] }))
				.sort((a, b) => b.score - a.score)
				.map((x) => x.item);
		} catch (e) {
			errors.push(`reranker: ${(e as Error).message}`);
		}
	}
	return { items, errors };
}
