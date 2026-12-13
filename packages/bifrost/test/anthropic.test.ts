import assert from "node:assert/strict";
import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { stream } from "@earendil-works/pi-ai/api/anthropic-messages";
import { toAnthropicProvider } from "../src/anthropic.ts";
import { type BifrostConfig, parseConfig } from "../src/config.ts";
import { buildIndex } from "../src/models-dev.ts";

const dev = buildIndex({
	anthropic: {
		models: {
			"claude-sonnet-5-5": {
				reasoning: true,
				modalities: { input: ["text", "image"], output: ["text"] },
				limit: { context: 200_000, output: 64_000 },
				cost: { input: 3, output: 15, cache_read: 0.3, cache_write: 3.75 },
			},
		},
	},
});

const base = { baseUrl: "https://g.example", apiKeyEnv: "BIFROST_VK", models: {} };
const api: BifrostConfig = {
	...base,
	anthropic: { mode: "api", oauthTokenEnv: "TOK", models: ["claude-sonnet-5-5"] },
};
const oauth: BifrostConfig = {
	...base,
	anthropic: { mode: "oauth", oauthTokenEnv: "TOK", models: ["claude-sonnet-5-5"] },
};

const provider = (c: BifrostConfig) => {
	if (!c.anthropic) throw new Error("no anthropic block");
	return toAnthropicProvider(c, c.anthropic, dev);
};

test("config: bare Claude ids and a known mode are required; the block is optional", () => {
	const parse = (anthropic: unknown) =>
		parseConfig({ bifrost: { baseUrl: "https://g", anthropic } });
	assert.equal(parse(undefined)?.anthropic, undefined);
	assert.equal(parse({ mode: "key", models: ["claude-haiku-5-5"] })?.anthropic, undefined);
	assert.equal(
		parse({ mode: "api", models: ["anthropic/claude-haiku-5-5", "gpt-5"] })?.anthropic,
		undefined,
	);
	assert.deepEqual(
		parse({ mode: "oauth", models: ["claude-haiku-5-5", "x/claude-y"] })?.anthropic,
		{
			mode: "oauth",
			oauthTokenEnv: "CLAUDE_CODE_OAUTH_TOKEN",
			models: ["claude-haiku-5-5"],
		},
	);
});

test("provider: route, auth and models per mode, with every secret an env reference", () => {
	const a = provider(api);
	assert.equal(a.baseUrl, "https://g.example/anthropic");
	assert.equal(a.apiKey, "$BIFROST_VK");
	assert.deepEqual(a.headers, { "x-bf-vk": "$BIFROST_VK" });

	const o = provider(oauth);
	assert.equal(o.baseUrl, "https://g.example/anthropic_passthrough");
	assert.equal(o.apiKey, "$TOK");
	assert.deepEqual(o.headers, { "x-bf-vk": "$BIFROST_VK" });

	for (const p of [a, o]) {
		assert.equal(p.api, "anthropic-messages");
		const [m] = (p.models ?? []) as {
			id: string;
			api: string;
			contextWindow: number;
			input: string[];
			cost: { input: number };
		}[];
		assert.equal(m?.id, "claude-sonnet-5-5");
		assert.equal(m?.api, "anthropic-messages");
		assert.equal(m?.contextWindow, 200_000);
		assert.deepEqual(m?.input, ["text", "image"]);
		assert.equal(m?.cost?.input, 3);
	}
});

/** The request pi-ai's Anthropic client sends for the provider, with `$VAR` references resolved. */
async function wire(c: BifrostConfig, env: Record<string, string>) {
	const p = provider(c);
	const resolve = (v: string) => v.replace(/\$([A-Z_]+)/g, (_, n: string) => env[n] ?? "");
	let seen: { url?: string; headers: IncomingHttpHeaders } | undefined;
	const server = createServer((req, res) => {
		seen = { url: req.url, headers: req.headers };
		res.writeHead(400, { "content-type": "application/json" }).end("{}");
	});
	await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
	try {
		const { port } = server.address() as AddressInfo;
		const m = p.models?.[0];
		if (!m || !p.baseUrl || !p.apiKey) throw new Error("incomplete provider");
		const model = {
			...m,
			provider: "bifrost-anthropic",
			api: "anthropic-messages" as const,
			baseUrl: p.baseUrl.replace("https://g.example", `http://127.0.0.1:${port}`),
			headers: Object.fromEntries(Object.entries(p.headers ?? {}).map(([k, v]) => [k, resolve(v)])),
		};
		const s = stream(
			model as never,
			{ messages: [{ role: "user", content: "hi", timestamp: 0 }] } as never,
			{ apiKey: resolve(p.apiKey), maxRetries: 0 } as never,
		);
		for await (const _ of s) {
			// drain: the stub answers 400
		}
	} finally {
		server.close();
	}
	return seen;
}

test("wire, api mode: typed route, virtual key as x-api-key and x-bf-vk, no bearer", async () => {
	const r = await wire(api, { BIFROST_VK: "sk-bf-vk1" });
	assert.equal(r?.url?.split("?")[0], "/anthropic/v1/messages");
	assert.equal(r?.headers["x-api-key"], "sk-bf-vk1");
	assert.equal(r?.headers["x-bf-vk"], "sk-bf-vk1");
	assert.equal(r?.headers.authorization, undefined);
});

test("wire, oauth mode: passthrough route, bearer token (pi OAuth mode) and x-bf-vk, no x-api-key", async () => {
	const r = await wire(oauth, { BIFROST_VK: "sk-bf-vk1", TOK: "sk-ant-oat01-secret" });
	assert.equal(r?.url?.split("?")[0], "/anthropic_passthrough/v1/messages");
	assert.equal(r?.headers.authorization, "Bearer sk-ant-oat01-secret");
	assert.equal(r?.headers["x-bf-vk"], "sk-bf-vk1");
	assert.equal(r?.headers["x-api-key"], undefined);
	assert.match(String(r?.headers["anthropic-beta"]), /oauth/);
});
