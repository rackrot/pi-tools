import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { fetchGatewayModels, toProviderModels } from "../src/models.ts";
import { buildIndex } from "../src/models-dev.ts";

const dev = buildIndex({
	google: {
		models: { "gemini-x": { reasoning: true, limit: { context: 1000, output: 100 } } },
	},
	anthropic: {
		models: {
			"claude-haiku-5-5": {
				cost: {
					input: 0.1,
					output: 0.5,
					tiers: [{ input: 0.5, output: 2.5, tier: { type: "context", size: 100_000 } }],
				},
			},
		},
	},
	"some-host": {
		models: {
			"MiniMaxAI/MiniMax-M2.5": {
				reasoning: true,
				modalities: { input: ["text", "image"], output: ["text"] },
				limit: { context: 200_000, output: 8000 },
				cost: { input: 0.3, output: 1.2, cache_read: 0.03 },
			},
			"embed-1": { modalities: { input: ["text"], output: ["embedding"] } },
		},
	},
});

test("gateway facts win over models.dev, which fills gaps; non-chat models are left out; extras are added", () => {
	const models = toProviderModels(
		[
			{ id: "gemini/gemini-x", context_length: 2000, pricing: { prompt: "0.000001" } },
			{ id: "command-code/MiniMaxAI/MiniMax-M2.5" },
			{ id: "llama/qwen3-embedding-4b" },
			{ id: "some-host/embed-1" },
		],
		dev,
		{
			"openrouter-decision/typesafe/jev-1.14": { type: "decision" },
			"gemini/gemini-x": { api: "openai-responses" },
		},
	);
	const by = Object.fromEntries(models.map((m) => [m.id, m as never as Record<string, unknown>]));
	assert.deepEqual(Object.keys(by).sort(), [
		"command-code/MiniMaxAI/MiniMax-M2.5",
		"gemini/gemini-x",
		"openrouter-decision/typesafe/jev-1.14",
	]);
	assert.equal(by["gemini/gemini-x"].contextWindow, 2000);
	assert.equal(by["gemini/gemini-x"].maxTokens, 100);
	assert.equal(by["gemini/gemini-x"].reasoning, true);
	assert.equal(by["gemini/gemini-x"].api, "openai-responses");
	assert.equal((by["gemini/gemini-x"].cost as { input: number }).input, 1);
	const mm = by["command-code/MiniMaxAI/MiniMax-M2.5"];
	assert.equal(mm.contextWindow, 200_000);
	assert.deepEqual(mm.input, ["text", "image"]);
	assert.equal((mm.cost as { cacheRead: number }).cacheRead, 0.03);
	const d = by["openrouter-decision/typesafe/jev-1.14"];
	assert.equal(d.type, "classifier");
	assert.equal(d.api, "openai-decisions");
});

test("models.dev context tiers apply only when the gateway's base price is the same one", () => {
	const cost = (id: string, prompt: string) =>
		(
			toProviderModels([{ id, pricing: { prompt } }], dev, {})[0] as unknown as {
				cost: { tiers?: { inputTokensAbove: number; input: number }[] };
			}
		).cost.tiers;
	assert.deepEqual(cost("anthropic/claude-haiku-5-5", "0.0000001"), [
		{ inputTokensAbove: 100_000, input: 0.5, output: 2.5, cacheRead: 0, cacheWrite: 0 },
	]);
	assert.equal(cost("anthropic/claude-haiku-5-5", "0.000001"), undefined);
});

test("model listing follows next_page_token and sends the key as a bearer token", async () => {
	const seen: (string | undefined)[] = [];
	const server = createServer((req, res) => {
		seen.push(req.headers.authorization);
		const next = new URL(req.url ?? "", "http://x").searchParams.get("page_token");
		res.end(
			JSON.stringify(
				next ? { data: [{ id: "b/2" }] } : { data: [{ id: "a/1" }], next_page_token: "t2" },
			),
		);
	});
	await new Promise<void>((r) => server.listen(0, r));
	try {
		const { port } = server.address() as { port: number };
		const all = await fetchGatewayModels(`http://127.0.0.1:${port}`, "k");
		assert.deepEqual(
			all.map((m) => m.id),
			["a/1", "b/2"],
		);
		assert.deepEqual(seen, ["Bearer k", "Bearer k"]);
	} finally {
		server.close();
	}
});
