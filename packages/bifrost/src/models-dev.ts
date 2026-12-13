import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { writeTextAtomic } from "@rackrot/pi-core/json";

/** Prices that apply once a request's input passes `inputTokensAbove`, as pi's `cost.tiers`. */
export interface CostTier {
	inputTokensAbove: number;
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
}

/** What is kept of a models.dev entry. Prices are US dollars per million tokens. */
export interface DevModel {
	reasoning?: boolean;
	input?: ("text" | "image")[];
	/** False when the model does not produce text, such as an embedding model. */
	textOutput?: boolean;
	contextWindow?: number;
	maxTokens?: number;
	cost?: { input?: number; output?: number; cacheRead?: number; cacheWrite?: number };
	tiers?: CostTier[];
}

/** `providerId/modelId` to its facts. */
export type DevIndex = Record<string, DevModel>;

const URL_ = "https://models.dev/api.json";
const MAX_AGE_MS = 24 * 3600_000;

/** models.dev provider ids for gateway providers whose ids differ. Others match by model id alone. */
const PROVIDER_MAP: Record<string, string> = { gemini: "google" };

interface RawModel {
	reasoning?: boolean;
	modalities?: { input?: string[]; output?: string[] };
	limit?: { context?: number; output?: number };
	cost?: {
		input?: number;
		output?: number;
		cache_read?: number;
		cache_write?: number;
		tiers?: {
			input?: number;
			output?: number;
			cache_read?: number;
			cache_write?: number;
			tier?: { type?: string; size?: number };
		}[];
	};
}

export function buildIndex(raw: Record<string, { models?: Record<string, RawModel> }>): DevIndex {
	const out: DevIndex = {};
	for (const [pid, p] of Object.entries(raw)) {
		for (const [mid, m] of Object.entries(p.models ?? {})) {
			out[`${pid}/${mid}`] = {
				reasoning: m.reasoning,
				input: m.modalities?.input?.filter(
					(i): i is "text" | "image" => i === "text" || i === "image",
				),
				textOutput: m.modalities?.output?.includes("text"),
				contextWindow: m.limit?.context,
				maxTokens: m.limit?.output,
				cost: m.cost && {
					input: m.cost.input,
					output: m.cost.output,
					cacheRead: m.cost.cache_read,
					cacheWrite: m.cost.cache_write,
				},
				tiers: m.cost?.tiers
					?.filter((t) => t.tier?.type === "context" && t.tier.size)
					.map((t) => ({
						inputTokensAbove: t.tier?.size as number,
						input: t.input ?? 0,
						output: t.output ?? 0,
						cacheRead: t.cache_read ?? 0,
						cacheWrite: t.cache_write ?? 0,
					})),
			};
		}
	}
	return out;
}

const bare = new WeakMap<DevIndex, Map<string, DevModel>>();

/** Model id (lowercase, without provider) to its first entry. */
function bareIds(index: DevIndex): Map<string, DevModel> {
	let m = bare.get(index);
	if (!m) {
		m = new Map();
		for (const [k, v] of Object.entries(index)) {
			const id = k.slice(k.indexOf("/") + 1).toLowerCase();
			if (!m.has(id)) m.set(id, v);
		}
		bare.set(index, m);
	}
	return m;
}

/**
 * Facts for a gateway model id (`provider/model`). The matching models.dev provider is tried first,
 * then any provider listing the same model id, then the last path segment of the id.
 */
export function lookup(index: DevIndex, id: string): DevModel | undefined {
	const slash = id.indexOf("/");
	const provider = id.slice(0, slash);
	const model = id.slice(slash + 1);
	const direct = index[`${PROVIDER_MAP[provider] ?? provider}/${model}`];
	if (direct) return direct;
	const byId = bareIds(index);
	return (
		byId.get(model.toLowerCase()) ?? byId.get(model.slice(model.lastIndexOf("/") + 1).toLowerCase())
	);
}

const FETCH_TIMEOUT_MS = 3_000;

/** Whether `PI_OFFLINE` is set, with pi's values: `1`, `true` or `yes`. */
export const isOffline = () =>
	["1", "true", "yes"].includes((process.env.PI_OFFLINE ?? "").toLowerCase());

export interface LoadOptions {
	/** A models.dev `api.json` saved earlier, such as at image build. When it parses it is used and nothing is fetched. */
	snapshotPath?: string;
	/** Skip the fetch. Default: `PI_OFFLINE`. */
	offline?: boolean;
	fetchFn?: typeof fetch;
}

/**
 * The snapshot when one is set and readable. Else the cached index when under a day old, else a fresh
 * fetch (3 s, none when offline); without a fetch, or when it fails, any cache, else empty.
 */
export async function loadModelsDev(
	cachePath: string,
	{ snapshotPath, offline = isOffline(), fetchFn = fetch }: LoadOptions = {},
): Promise<DevIndex> {
	if (snapshotPath) {
		try {
			return buildIndex(JSON.parse(readFileSync(snapshotPath, "utf8")));
		} catch {
			// Missing or invalid: fall through to the cache and the fetch.
		}
	}
	const cached = () => {
		try {
			return JSON.parse(readFileSync(cachePath, "utf8")) as DevIndex;
		} catch {
			return undefined;
		}
	};
	if (existsSync(cachePath) && Date.now() - statSync(cachePath).mtimeMs < MAX_AGE_MS) {
		const c = cached();
		if (c) return c;
	}
	if (offline) return cached() ?? {};
	try {
		const res = await fetchFn(URL_, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
		if (!res.ok) throw new Error(`models.dev ${res.status}`);
		const index = buildIndex((await res.json()) as never);
		mkdirSync(dirname(cachePath), { recursive: true });
		writeTextAtomic(cachePath, JSON.stringify(index));
		return index;
	} catch {
		return cached() ?? {};
	}
}
