# @rackrot/pi-bifrost

Registers a [Bifrost](https://github.com/maximhq/bifrost) gateway as one pi provider, `bifrost`.
Every upstream behind the gateway shows up as `bifrost/<provider>/<model>`, for chat and decision
models. Facts the gateway's `/v1/models` does not report (context window, output limit, price,
image input, reasoning) come from [models.dev](https://models.dev).

## Install

```bash
pi install npm:@rackrot/pi-bifrost
```

## Config (global `~/.pi/agent/rackrot/config.json(c)` only)

```json
{
	"bifrost": {
		"baseUrl": "https://bifrost.example.com",
		"apiKeyEnv": "BIFROST_VK",
		"models": {
			"openrouter-decision/typesafe/jev-1.14": { "type": "decision" },
			"anthropic/claude-haiku-5-5": { "api": "openai-responses" }
		}
	}
}
```

- `baseUrl`: the gateway. The project layer is ignored, because this names the host that receives the key.
- `apiKeyEnv`: environment variable holding a Bifrost virtual key (default `BIFROST_VK`), sent as a bearer token. The dashboard login does not work for inference.
- `models`: models to add, keyed by the gateway's `provider/model` id, for ones `/v1/models` does not list, such as decision models. An entry for a listed model overrides what the gateway and models.dev report. Fields: `type` (`chat` or `decision`), `name`, `api` (`openai-completions` default, or `openai-responses`), `reasoning`, `input`, `contextWindow`, `maxTokens`, `cost` (US dollars per million tokens).
- `anthropic`: optional, Claude through the gateway as a second provider, `bifrost-anthropic` (see below).
- `modelsDevFile`: optional absolute path of a saved copy of `https://models.dev/api.json` (for example `curl -fsSL https://models.dev/api.json -o /opt/pi/models-dev.json` when building an image). When it exists and parses, it is the source of model facts and models.dev is never fetched, which suits hosts that block it. A missing or invalid file is ignored. Global config only.

Without a `baseUrl` the extension does nothing. If the variable named by `apiKeyEnv` is unset, it warns at session start and registers no provider (neither `bifrost` nor `bifrost-anthropic`). `/rackrot-config` (section Bifrost) edits `baseUrl` and `apiKeyEnv`; set `models` in the file.

## Claude (Anthropic)

The `/v1` provider only speaks the OpenAI wire formats. `bifrost.anthropic` registers a second provider,
`bifrost-anthropic`, that speaks `anthropic-messages` to the gateway's Anthropic routes. Models show as
`bifrost-anthropic/<id>`.

```json
{
	"bifrost": {
		"baseUrl": "https://bifrost.example.com",
		"anthropic": {
			"mode": "api",
			"models": ["claude-haiku-5-5", "claude-sonnet-5-5"]
		}
	}
}
```

- `mode: "api"`: a regular Anthropic API key held by Bifrost, through the typed route `<baseUrl>/anthropic`. The virtual key (`apiKeyEnv`) is sent as `x-api-key` and `x-bf-vk`. Probed live against Bifrost v2.9.0 on 2026-12-13: that request shape returns 200. The route answers from the gateway's provider key when the caller sends no Anthropic credential, and only for the models the virtual key and provider key allow (others return 403).
- `mode: "oauth"`: a Claude subscription token (`sk-ant-oat…`, from `claude setup-token`) through `<baseUrl>/anthropic_passthrough`. The token comes from the variable named by `oauthTokenEnv` (default `CLAUDE_CODE_OAUTH_TOKEN`); pi's OAuth mode sends it as a bearer token with the Claude Code identity the subscription needs, and the virtual key goes in `x-bf-vk`. Without the token variable it warns at session start and registers no Claude provider.
- `models`: bare ids (`claude-sonnet-5-5`, not `anthropic/claude-sonnet-5-5`), because virtual-key model allowlists match them literally. One mode per config. Facts (context, output limit, price, image input, reasoning) come from models.dev, else defaults.
- Keys are `$VAR` references that pi resolves per request; nothing is written to disk. Like the rest of the block, this is read from the global config only.

The provider is named `bifrost-anthropic`, not `anthropic`, on purpose: `anthropic` is pi's built-in provider, and extensions such as `@gotgenes/pi-anthropic-auth` reshape its auth and system prompt, which would fight the gateway's key and pi's OAuth mode.

## Embedding, reranking and decisions for search

Core's shared `retrieval` block already talks to Bifrost; no extension is needed for it. Embedding
and reranking use the `http` provider on the gateway's `/v1`, and decisions use the `typesafe`
provider on its `/typesafe` route, with the same virtual key:

```json
{
	"retrieval": {
		"embedding": {
			"provider": "http",
			"baseUrl": "https://bifrost.example.com/v1",
			"model": "llama/qwen3-embedding-4b",
			"apiKeyEnv": "BIFROST_VK"
		},
		"reranker": {
			"provider": "http",
			"baseUrl": "https://bifrost.example.com/v1",
			"model": "llama/qwen3-reranker-0.6b",
			"apiKeyEnv": "BIFROST_VK"
		},
		"decision": {
			"enabled": true,
			"provider": "typesafe",
			"baseUrl": "https://bifrost.example.com/typesafe",
			"model": "openrouter-decision/typesafe/jev-1.14",
			"apiKeyEnv": "BIFROST_VK"
		}
	}
}
```

NVIDIA's `nvidia/nvidia/nemotron-3.5-embed-1b` and `-8b` embed queries and documents differently and
reject a request without `input_type`. Set `"asymmetric": true` in the `embedding` block: pi-core then sends
`input_type` and the `x-bf-passthrough-extra-params` header that makes the gateway forward it.

Changing the embedding model, or `asymmetric`, re-embeds stored vectors. Decision models are not listed by `/v1/models`;
use the id of the Bifrost provider that serves them, here `openrouter-decision/…`.

## Behavior

- Models are listed at startup. A gateway that is unreachable then leaves the provider unregistered, with a notice at session start.
- Chat requests to both providers carry the Pi session id in two headers: `CommandCode-Session-Id` ([Command Code rejects requests without one](https://commandcode.ai/docs/provider#session-id)) and `x-bf-session-id` (Bifrost keeps a session on the same provider key, and groups its requests in traces). A header that is already set, for example by another extension, is left alone. A subagent sends its own id. Compaction and branch summaries send a new id per call, because Pi gives them none. Decision requests, and extension calls that pass no `sessionId`, send neither header.
- Each fact is taken from the config entry, else the gateway, else models.dev, else a default (128k context, 16k output, text input, free).
- Embedding, reranking and speech models are left out of the chat list.
- Decision models use pi's `openai-decisions` classifier API, which matches the gateway's `/v1/decisions`.
- Facts from models.dev come from `modelsDevFile` when it is set and parses, with no request at all. Otherwise the index is cached for a day at `<agent dir>/rackrot/models-dev.json`; a refresh waits at most 3 s, and a failed refresh uses the old cache. With `PI_OFFLINE` set to `1`, `true` or `yes` there is no refresh: the cache, even a stale one, else nothing (defaults apply).
- Failover between accounts and providers is the gateway's job: configure it in Bifrost.
