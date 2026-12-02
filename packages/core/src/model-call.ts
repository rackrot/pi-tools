import type { Tool } from "@earendil-works/pi-ai";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { loadConfig } from "./model-alias/config.ts";
import { ALIAS_PROVIDER, aliasCandidates } from "./model-alias/resolve.ts";
import { isUsageLimitError } from "./model-alias/select.ts";
import { markExhausted } from "./model-alias/state.ts";

export const THINKING = ["minimal", "low", "medium", "high", "xhigh", "max"] as const;
export type Thinking = (typeof THINKING)[number];

/** One model to call: `provider/model` plus optional thinking level. */
export interface ModelRef {
	model: string;
	thinking?: Thinking;
}

const isObj = (v: unknown): v is Record<string, unknown> =>
	!!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const thinking = (v: unknown) => THINKING.find((t) => t === v);

/** Accepts `"provider/model"` or `{ model, thinking? }`. */
export function parseRef(v: unknown, inherit?: Thinking): ModelRef | undefined {
	if (typeof v === "string") {
		const model = str(v);
		return model?.includes("/") ? { model, thinking: inherit } : undefined;
	}
	if (!isObj(v)) return undefined;
	const model = str(v.model ?? v.id);
	if (!model?.includes("/")) return undefined;
	return { model, thinking: thinking(v.thinking) ?? inherit };
}

/** Splits `provider/model`; the model id may itself contain slashes. */
export function splitModel(model: string): { provider: string; id: string } {
	const i = model.indexOf("/");
	return { provider: model.slice(0, i), id: model.slice(i + 1) };
}

export interface ModelCallOptions {
	system: string;
	prompt: string;
	maxTokens?: number;
	timeoutSeconds: number;
	signal?: AbortSignal;
	/** Offers the model one tool; the arguments of its call come back as `args` (see `structuredCall`). */
	tool?: Tool;
}

export interface ModelReply {
	ref: ModelRef;
	text: string;
	/** Arguments of the model's call to `o.tool`, when it made one. */
	args?: unknown;
}

/** One completion, tool-less unless `o.tool` is set. Throws with a readable message on any failure. */
export async function callModel(
	ctx: Pick<ExtensionContext, "modelRegistry">,
	ref: ModelRef,
	o: ModelCallOptions,
): Promise<ModelReply> {
	const { provider, id } = splitModel(ref.model);
	if (provider !== ALIAS_PROVIDER) return { ref, ...(await complete(ctx, ref, o)) };

	// An alias is not in a bare registry; resolve it to its concrete entries, failing over on usage limits.
	const config = loadConfig();
	const entries = aliasCandidates(ctx.modelRegistry, config, id);
	if (!entries.length)
		throw new Error(`${ref.model}: no usable entry (unknown alias, missing model or credentials)`);
	let error: unknown;
	for (const entry of entries) {
		try {
			return { ref, ...(await complete(ctx, { ...ref, model: entry }, o)) };
		} catch (e) {
			error = e;
			if (!isUsageLimitError(e instanceof Error ? e.message : String(e))) break;
			markExhausted(entry, Date.now() + config.cooldownMs);
		}
	}
	throw error;
}

async function complete(
	ctx: Pick<ExtensionContext, "modelRegistry">,
	ref: ModelRef,
	o: ModelCallOptions,
): Promise<{ text: string; args?: unknown }> {
	const { provider, id } = splitModel(ref.model);
	const model = ctx.modelRegistry.find(provider, id);
	if (!model) throw new Error(`model ${ref.model} not found`);
	if (model.api === "pi-virtual") throw new Error(`${ref.model} is a virtual model`);
	const signal = AbortSignal.any([
		AbortSignal.timeout(o.timeoutSeconds * 1000),
		...(o.signal ? [o.signal] : []),
	]);
	const msg = await ctx.modelRegistry
		.streamSimple(
			model,
			{
				systemPrompt: o.system,
				messages: [{ role: "user", content: o.prompt, timestamp: Date.now() }],
				tools: o.tool && [o.tool],
			},
			{ signal, maxTokens: o.maxTokens, reasoning: ref.thinking },
		)
		.result();
	if (msg.stopReason === "error" || msg.stopReason === "aborted") {
		throw new Error(msg.errorMessage ?? msg.stopReason);
	}
	const text = msg.content
		.flatMap((c) => (c.type === "text" ? c.text : []))
		.join("")
		.trim();
	const call = msg.content.find((c) => c.type === "toolCall" && c.name === o.tool?.name);
	const args = call?.type === "toolCall" ? call.arguments : undefined;
	if (!text && args === undefined) throw new Error("empty response");
	return { text, args };
}
