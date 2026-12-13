import type { ProviderModelConfig } from "@earendil-works/pi-coding-agent";
import type { ModelOverride } from "./config.ts";
import { type DevIndex, type DevModel, lookup } from "./models-dev.ts";

/** The fields of `/v1/models` entries that are used. Pricing is dollars per token, as strings. */
export interface GatewayModel {
	id: string;
	name?: string;
	context_length?: number;
	max_input_tokens?: number;
	max_output_tokens?: number;
	pricing?: Record<string, string | undefined>;
	reasoning?: object;
	supported_methods?: string[];
	architecture?: { input_modalities?: string[] };
}

const DEFAULT_CONTEXT = 128_000;
const DEFAULT_MAX_TOKENS = 16_384;
const DEFAULT_DECISION_CONTEXT = 32_000;
const NOT_CHAT = /embed|rerank|decision/i;
const ZERO_COST = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

/** Every model of the gateway, following `next_page_token`. */
export async function fetchGatewayModels(
	baseUrl: string,
	key: string,
	fetchFn: typeof fetch = fetch,
): Promise<GatewayModel[]> {
	const out: GatewayModel[] = [];
	let token: string | undefined;
	do {
		const url = new URL("/v1/models", baseUrl);
		url.searchParams.set("page_size", "1000");
		if (token) url.searchParams.set("page_token", token);
		const res = await fetchFn(url, {
			headers: { authorization: `Bearer ${key}` },
			signal: AbortSignal.timeout(15_000),
		});
		if (!res.ok) throw new Error(`${url.pathname} ${res.status}`);
		const body = (await res.json()) as { data?: GatewayModel[]; next_page_token?: string };
		out.push(...(body.data ?? []));
		token = body.next_page_token || undefined;
	} while (token);
	return out;
}

const perMillion = (v: string | undefined) => {
	const n = Number(v);
	return v !== undefined && Number.isFinite(n) ? Number((n * 1e6).toPrecision(10)) : undefined;
};

const pick = <T>(...vs: (T | undefined)[]) => vs.find((v) => v !== undefined);

/** Models that are not chat models: embeddings, rerankers, decision models, or ones that produce no text. */
const isChat = (m: GatewayModel, dev?: DevModel) =>
	!NOT_CHAT.test(m.id) &&
	(!m.supported_methods?.length || m.supported_methods.includes("generateContent")) &&
	dev?.textOutput !== false;

/**
 * The pi model for each gateway model that chats, plus every `overrides` entry. Each fact comes from
 * the override, else the gateway, else models.dev, else a fixed default.
 */
export function toProviderModels(
	gateway: GatewayModel[],
	dev: DevIndex,
	overrides: Record<string, ModelOverride>,
): ProviderModelConfig[] {
	const listed = new Set(gateway.map((m) => m.id));
	const out: ProviderModelConfig[] = [];
	for (const m of gateway) {
		const o = overrides[m.id];
		const d = lookup(dev, m.id);
		if (o?.type === "decision" || (!o && !isChat(m, d))) continue;
		out.push(chat(m.id, m, d, o));
	}
	for (const [id, o] of Object.entries(overrides)) {
		if (o.type === "decision") out.push(decision(id, o));
		else if (!listed.has(id)) out.push(chat(id, undefined, lookup(dev, id), o));
	}
	return out;
}

export function chat(
	id: string,
	m: GatewayModel | undefined,
	d: DevModel | undefined,
	o: ModelOverride | undefined,
): ProviderModelConfig {
	const price = m?.pricing;
	const input = perMillion(price?.prompt);
	const output = perMillion(price?.completion);
	// Tiers are models.dev's, so use them only where the gateway's base price is the same one.
	const tiers =
		!o?.cost && d?.tiers?.length && (input === undefined || input === d.cost?.input)
			? d.tiers
			: undefined;
	return {
		id,
		name: o?.name ?? m?.name ?? id,
		api: o?.api ?? "openai-completions",
		reasoning: pick(o?.reasoning, m?.reasoning ? true : undefined, d?.reasoning) ?? false,
		input: pick(
			o?.input,
			m?.architecture?.input_modalities?.filter(
				(i): i is "text" | "image" => i === "text" || i === "image",
			),
			d?.input,
		) ?? ["text"],
		cost: {
			input: pick(o?.cost?.input, input, d?.cost?.input) ?? 0,
			output: pick(o?.cost?.output, output, d?.cost?.output) ?? 0,
			cacheRead:
				pick(o?.cost?.cacheRead, perMillion(price?.input_cache_read), d?.cost?.cacheRead) ?? 0,
			cacheWrite:
				pick(o?.cost?.cacheWrite, perMillion(price?.input_cache_write), d?.cost?.cacheWrite) ?? 0,
			...(tiers && { tiers }),
		},
		contextWindow:
			pick(o?.contextWindow, m?.context_length, m?.max_input_tokens, d?.contextWindow) ??
			DEFAULT_CONTEXT,
		maxTokens: pick(o?.maxTokens, m?.max_output_tokens, d?.maxTokens) ?? DEFAULT_MAX_TOKENS,
	};
}

/** Decision models are not listed by the gateway. Pi's `openai-decisions` API matches `/v1/decisions`. */
function decision(id: string, o: ModelOverride): ProviderModelConfig {
	return {
		type: "classifier",
		id,
		name: o.name ?? id,
		api: "openai-decisions",
		input: o.input ?? ["text"],
		cost: { ...ZERO_COST, ...o.cost },
		contextWindow: o.contextWindow ?? DEFAULT_DECISION_CONTEXT,
	};
}
