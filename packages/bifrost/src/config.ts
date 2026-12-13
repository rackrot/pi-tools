import { configPath, readConfig } from "@rackrot/pi-core/config";

/** Per-model facts set in config. They add models the gateway does not list and win over every other source. */
export interface ModelOverride {
	/** `decision` registers a decision model; the default is `chat`. */
	type?: "chat" | "decision";
	name?: string;
	/** Chat only: `openai-completions` (default) or `openai-responses`. */
	api?: "openai-completions" | "openai-responses";
	reasoning?: boolean;
	input?: ("text" | "image")[];
	contextWindow?: number;
	maxTokens?: number;
	/** US dollars per million tokens. */
	cost?: { input?: number; output?: number; cacheRead?: number; cacheWrite?: number };
}

/** Claude through the gateway, as the provider `bifrost-anthropic`. */
export interface AnthropicConfig {
	/** `api`: the gateway's Anthropic route, keyed by the virtual key. `oauth`: a Claude subscription token through `/anthropic_passthrough`. */
	mode: "api" | "oauth";
	/** Name of the environment variable holding the subscription token. Used by `oauth` only. */
	oauthTokenEnv: string;
	/** Bare ids such as `claude-sonnet-5-5`: the gateway's key allowlists match them literally. */
	models: string[];
}

export interface BifrostConfig {
	baseUrl: string;
	/** Name of the environment variable holding the virtual key. Keys are never stored in config. */
	apiKeyEnv: string;
	/** Keyed by the gateway's `provider/model` id. */
	models: Record<string, ModelOverride>;
	anthropic?: AnthropicConfig;
	/** A saved models.dev `api.json`. When it parses, it replaces the fetch. */
	modelsDevFile?: string;
}

export const DEFAULT_KEY_ENV = "BIFROST_VK";
export const DEFAULT_OAUTH_ENV = "CLAUDE_CODE_OAUTH_TOKEN";
/** A bare Claude model id, as the Anthropic route takes it. */
export const CLAUDE_ID = /^claude-[^/\s]+$/;

const isObj = (v: unknown): v is Record<string, unknown> =>
	!!v && typeof v === "object" && !Array.isArray(v);

function parseAnthropic(raw: unknown): AnthropicConfig | undefined {
	if (!isObj(raw) || (raw.mode !== "api" && raw.mode !== "oauth")) return undefined;
	const models = Array.isArray(raw.models)
		? raw.models.filter((m): m is string => typeof m === "string" && CLAUDE_ID.test(m))
		: [];
	if (!models.length) return undefined;
	return {
		mode: raw.mode,
		oauthTokenEnv:
			typeof raw.oauthTokenEnv === "string" && raw.oauthTokenEnv
				? raw.oauthTokenEnv
				: DEFAULT_OAUTH_ENV,
		models,
	};
}

/**
 * The `bifrost` block of the global config, or `undefined` without a base URL. The project layer is
 * never read: the block names the host that receives the key.
 */
export function parseConfig(global: Record<string, unknown>): BifrostConfig | undefined {
	const raw = isObj(global.bifrost) ? global.bifrost : {};
	if (typeof raw.baseUrl !== "string" || !raw.baseUrl.trim()) return undefined;
	return {
		baseUrl: raw.baseUrl.trim().replace(/\/+$/, ""),
		apiKeyEnv: typeof raw.apiKeyEnv === "string" && raw.apiKeyEnv ? raw.apiKeyEnv : DEFAULT_KEY_ENV,
		models: isObj(raw.models)
			? (Object.fromEntries(Object.entries(raw.models).filter(([, v]) => isObj(v))) as Record<
					string,
					ModelOverride
				>)
			: {},
		anthropic: parseAnthropic(raw.anthropic),
		modelsDevFile:
			typeof raw.modelsDevFile === "string" && raw.modelsDevFile ? raw.modelsDevFile : undefined,
	};
}

export const loadConfig = (cwd: string, agentDir?: string) =>
	parseConfig(readConfig(configPath("global", cwd, agentDir)));
