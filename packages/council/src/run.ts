import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { callModel, type ModelCallOptions, type ModelRef } from "@rackrot/pi-core/model-call";

export { splitModel } from "@rackrot/pi-core/model-call";

export type CallOptions = ModelCallOptions;

export interface CallResult {
	ref: ModelRef;
	text: string;
}

/**
 * The session's model as `provider/model`. A model alias (`alias/<name>`) is returned as is:
 * `callModel` resolves it to its concrete entries and fails over between them.
 */
export const sessionModelId = (model: { provider: string; id: string } | undefined) =>
	model && `${model.provider}/${model.id}`;

/** Tries each ref in order; the error lists every failure. */
export async function callChain(
	ctx: ExtensionContext,
	chain: ModelRef[],
	o: CallOptions,
): Promise<CallResult> {
	const errors: string[] = [];
	for (const ref of chain) {
		try {
			return await callModel(ctx, ref, o);
		} catch (e) {
			if (o.signal?.aborted) throw e;
			errors.push(`${ref.model}: ${(e as Error).message}`);
		}
	}
	throw new Error(errors.join("; ") || "no model configured");
}
