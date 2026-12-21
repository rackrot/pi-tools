import { join } from "node:path";
import { type ExtensionAPI, getAgentDir } from "@earendil-works/pi-coding-agent";
import { registerConfigSection } from "@rackrot/pi-core/config-ui";
import { ANTHROPIC_PROVIDER, toAnthropicProvider } from "./anthropic.ts";
import { loadConfig } from "./config.ts";
import { fetchGatewayModels, toProviderModels } from "./models.ts";
import { loadModelsDev } from "./models-dev.ts";
import { toSessionProvider } from "./provider.ts";

const PROVIDER = "bifrost";

export default async function (pi: ExtensionAPI) {
	registerConfigSection({
		id: "bifrost",
		label: "Bifrost",
		example: {
			bifrost: {
				baseUrl: "https://bifrost.example.com",
				apiKeyEnv: "BIFROST_VK",
				models: { "openrouter-decision/typesafe/jev-1.14": { type: "decision" } },
			},
		},
		fields: [
			{
				path: ["bifrost", "baseUrl"],
				label: "Gateway URL",
				description: "Global config only. Extra models are edited in the config file.",
				kind: "text",
			},
			{
				path: ["bifrost", "apiKeyEnv"],
				label: "Virtual key variable",
				description: "Name of the environment variable holding the key (default BIFROST_VK).",
				kind: "text",
			},
		],
		summary: (ctx) => {
			const c = loadConfig(ctx.cwd);
			return c ? `${c.baseUrl}, ${Object.keys(c.models).length} extra models` : "not configured";
		},
	});

	const config = loadConfig(process.cwd());
	if (!config) return;
	const key = process.env[config.apiKeyEnv];
	if (!key) {
		pi.on("session_start", (_e, ctx) =>
			ctx.ui.notify(`bifrost: $${config.apiKeyEnv} is not set`, "warning"),
		);
		return;
	}

	const cache = join(getAgentDir(), "rackrot");
	const [gateway, dev] = await Promise.allSettled([
		fetchGatewayModels(config.baseUrl, key),
		loadModelsDev(join(cache, "models-dev.json"), { snapshotPath: config.modelsDevFile }),
	]);
	const index = dev.status === "fulfilled" ? dev.value : {};

	// Claude does not depend on the gateway's model list, so an unreachable `/v1/models` keeps it.
	const { anthropic } = config;
	if (anthropic?.mode === "oauth" && !process.env[anthropic.oauthTokenEnv]) {
		pi.on("session_start", (_e, ctx) =>
			ctx.ui.notify(`bifrost: $${anthropic.oauthTokenEnv} is not set`, "warning"),
		);
	} else if (anthropic) {
		const claude = toAnthropicProvider(config, anthropic, index);
		pi.registerProvider(toSessionProvider(ANTHROPIC_PROVIDER, claude));
	}

	if (gateway.status === "fulfilled") {
		pi.registerProvider(
			toSessionProvider(PROVIDER, {
				name: "Bifrost",
				baseUrl: `${config.baseUrl}/v1`,
				apiKey: `$${config.apiKeyEnv}`,
				api: "openai-completions",
				models: toProviderModels(gateway.value, index, config.models),
			}),
		);
	} else {
		pi.on("session_start", (_e, ctx) =>
			ctx.ui.notify(`bifrost: cannot list models: ${(gateway.reason as Error).message}`, "error"),
		);
	}
}
