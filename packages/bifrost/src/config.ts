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

export interface BifrostConfig {
	baseUrl: string;
	/** Name of the environment variable holding the virtual key. Keys are never stored in config. */
	apiKeyEnv: string;
	/** Keyed by the gateway's `provider/model` id. */
	models: Record<string, ModelOverride>;
}

export const DEFAULT_KEY_ENV = "BIFROST_VK";

const isObj = (v: unknown): v is Record<string, unknown> =>
	!!v && typeof v === "object" && !Array.isArray(v);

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
	};
}

export const loadConfig = (cwd: string, agentDir?: string) =>
	parseConfig(readConfig(configPath("global", cwd, agentDir)));
