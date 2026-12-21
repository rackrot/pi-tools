import type { Api, Model, ProviderHeaders, ProviderStreams } from "@earendil-works/pi-ai";
import * as piAi from "@earendil-works/pi-ai/compat";
import type { ProviderConfig } from "@earendil-works/pi-coding-agent";

/** Command Code wants the first on every request; Bifrost pins a session to one provider key by the second. */
const SESSION_HEADERS = ["CommandCode-Session-Id", "x-bf-session-id"];

/** Adds the session headers nothing has set yet. A call without a session id is left alone. */
function withSession<T extends { sessionId?: string; headers?: ProviderHeaders }>(options?: T) {
	const id = options?.sessionId;
	if (!id) return options;
	const set = new Set(Object.keys(options.headers ?? {}).map((name) => name.toLowerCase()));
	const add = SESSION_HEADERS.filter((name) => !set.has(name.toLowerCase()));
	return {
		...options,
		headers: { ...options.headers, ...Object.fromEntries(add.map((name) => [name, id])) },
	};
}

const sessionStreams = (api: ProviderStreams): ProviderStreams => ({
	stream: (model, context, options) => api.stream(model, context, withSession(options)),
	streamSimple: (model, context, options) => api.streamSimple(model, context, withSession(options)),
});

/**
 * A pi-ai provider for `config`, whose `apiKey` and `headers` are `$VAR` references. It is
 * registered in this form, not as a config, so the session headers are added by the provider itself:
 * every session that shares it gets them, including subagents that load no extensions.
 */
export function toSessionProvider(id: string, config: ProviderConfig) {
	const { name = id, baseUrl = "", apiKey = "", api, headers = {}, models = [] } = config;
	// Pi's own env-key auth (login prompt, stored credential), plus the provider headers.
	const key = piAi.envApiKeyAuth(name, [apiKey.slice(1)]);
	return piAi.createProvider({
		id,
		name,
		baseUrl,
		auth: {
			apiKey: {
				...key,
				resolve: async (input) => {
					const result = await key.resolve(input);
					if (!result) return undefined;
					const resolved: ProviderHeaders = {};
					for (const [header, ref] of Object.entries(headers)) {
						const value = await input.ctx.env(ref.slice(1));
						if (!value) return undefined;
						resolved[header] = value;
					}
					return { ...result, auth: { ...result.auth, headers: resolved } };
				},
			},
		},
		models: models.map((m) => ({ ...m, provider: id, baseUrl, api: m.api ?? api }) as Model<Api>),
		api: {
			"openai-completions": sessionStreams(piAi.openAICompletionsApi()),
			"openai-responses": sessionStreams(piAi.openAIResponsesApi()),
			"anthropic-messages": sessionStreams(piAi.anthropicMessagesApi()),
		},
		// Pi 1.10 has no classifier registry, and offers no classification through this provider.
		classifiers: {
			"openai-decisions": piAi.getClassifierApiProvider?.("openai-decisions"),
		},
	});
}
