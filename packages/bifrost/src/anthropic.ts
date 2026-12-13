import type { ProviderConfig } from "@earendil-works/pi-coding-agent";
import type { AnthropicConfig, BifrostConfig } from "./config.ts";
import { chat } from "./models.ts";
import { type DevIndex, lookup } from "./models-dev.ts";

export const ANTHROPIC_PROVIDER = "bifrost-anthropic";

/**
 * The `bifrost-anthropic` provider. Values naming the keys are `$VAR` references that pi resolves
 * per request, so no secret is held here.
 *
 * - `api`: the gateway's typed Anthropic route. The virtual key goes in `x-api-key` (pi's Anthropic
 *   client sends `apiKey` there) and in `x-bf-vk`.
 * - `oauth`: the `/anthropic_passthrough` route. The subscription token is the `apiKey`, so pi's
 *   OAuth mode sends it as a bearer token with the Claude Code identity the subscription requires;
 *   the virtual key goes in `x-bf-vk`.
 */
export function toAnthropicProvider(
	config: BifrostConfig,
	{ mode, oauthTokenEnv, models }: AnthropicConfig,
	dev: DevIndex,
): ProviderConfig {
	const vk = `$${config.apiKeyEnv}`;
	return {
		name: "Bifrost Anthropic",
		baseUrl: `${config.baseUrl}${mode === "api" ? "/anthropic" : "/anthropic_passthrough"}`,
		apiKey: mode === "api" ? vk : `$${oauthTokenEnv}`,
		api: "anthropic-messages",
		headers: { "x-bf-vk": vk },
		models: models.map((id) => ({
			...chat(id, undefined, lookup(dev, `anthropic/${id}`), undefined),
			api: "anthropic-messages",
		})),
	};
}
