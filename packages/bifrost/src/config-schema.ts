import { type Fragment, globalOnly, obj, record } from "@rackrot/pi-core/config-schema";
import { Type } from "typebox";
import { DEFAULT_KEY_ENV, DEFAULT_OAUTH_ENV } from "./config.ts";

const num = (description: string) => Type.Optional(Type.Number({ minimum: 0, description }));

export const bifrostSchema: Fragment = {
	bifrost: globalOnly(
		obj(
			{
				baseUrl: Type.Optional(
					Type.String({ description: "Gateway URL, for example `https://bifrost.example.com`." }),
				),
				apiKeyEnv: Type.Optional(
					Type.String({
						default: DEFAULT_KEY_ENV,
						description: "Name of the environment variable holding a Bifrost virtual key.",
					}),
				),
				models: Type.Optional(
					record(
						"^[^/\\s]+/\\S+$",
						obj(
							{
								type: Type.Optional(
									Type.Union([Type.Literal("chat"), Type.Literal("decision")], {
										description: "`decision` registers a decision model. Default `chat`.",
									}),
								),
								name: Type.Optional(Type.String()),
								api: Type.Optional(
									Type.Union(
										[Type.Literal("openai-completions"), Type.Literal("openai-responses")],
										{
											description: "Chat wire protocol. Default `openai-completions`.",
										},
									),
								),
								reasoning: Type.Optional(Type.Boolean()),
								input: Type.Optional(
									Type.Array(Type.Union([Type.Literal("text"), Type.Literal("image")])),
								),
								contextWindow: Type.Optional(Type.Integer({ minimum: 1 })),
								maxTokens: Type.Optional(Type.Integer({ minimum: 1 })),
								cost: Type.Optional(
									obj(
										{
											input: num("US dollars per million input tokens."),
											output: num("US dollars per million output tokens."),
											cacheRead: num("US dollars per million cache-read tokens."),
											cacheWrite: num("US dollars per million cache-write tokens."),
										},
										"Price per million tokens.",
									),
								),
							},
							"Facts for one model.",
						),
						"Models to add, keyed by `provider/model`, for ones `/v1/models` does not list (decision models). Entries for listed models override what the gateway and models.dev report.",
					),
				),
				modelsDevFile: Type.Optional(
					Type.String({
						description:
							"Absolute path of a saved `https://models.dev/api.json`, for example one baked into an image. When it parses it is used and models.dev is not fetched.",
					}),
				),
				anthropic: Type.Optional(
					obj(
						{
							mode: Type.Union([Type.Literal("api"), Type.Literal("oauth")], {
								description:
									"`api`: the gateway's Anthropic route with the virtual key. `oauth`: a Claude subscription token through `/anthropic_passthrough`.",
							}),
							oauthTokenEnv: Type.Optional(
								Type.String({
									default: DEFAULT_OAUTH_ENV,
									description:
										"Name of the environment variable holding the subscription token (`claude setup-token`). `oauth` only.",
								}),
							),
							models: Type.Array(Type.String({ pattern: "^claude-[^/\\s]+$" }), {
								minItems: 1,
								description:
									"Bare Claude ids, for example `claude-sonnet-5-5`. The gateway's key allowlists match them literally.",
							}),
						},
						"Claude through the gateway, as the provider `bifrost-anthropic`.",
					),
				),
			},
			"The Bifrost gateway: its URL, the variable holding the virtual key, and extra models.",
		),
	),
};
