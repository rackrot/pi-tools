import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveRetrieval } from "../src/retrieval-config.ts";

test("layers override the core defaults field by field, later layers win, and bad fields are dropped", () => {
	const cfg = resolveRetrieval(
		{ reranker: { provider: "none" } },
		{
			embedding: { provider: "http", baseUrl: "https://e.example", model: "a" },
			decision: { enabled: true, threshold: 2 },
		},
		{ embedding: { model: "b", provider: "nope" } },
		"not an object",
	);
	assert.deepEqual(cfg.embedding, { provider: "http", baseUrl: "https://e.example", model: "b" });
	assert.equal(cfg.reranker.provider, "none");
	assert.equal(cfg.decision.enabled, true);
	assert.equal(cfg.decision.threshold, 0.5);
});

test("an asymmetric embedder sends input_type and the passthrough header; a plain one sends neither", async () => {
	const { createServer } = await import("node:http");
	const { createEmbedder } = await import("../src/retrieval.ts");
	const seen: { body: Record<string, unknown>; passthrough?: string }[] = [];
	const server = createServer((req, res) => {
		let raw = "";
		req.on("data", (c) => {
			raw += c;
		});
		req.on("end", () => {
			seen.push({
				body: JSON.parse(raw),
				passthrough: req.headers["x-bf-passthrough-extra-params"] as string | undefined,
			});
			res.setHeader("content-type", "application/json");
			res.end(JSON.stringify({ data: [{ index: 0, embedding: [3, 4] }] }));
		});
	});
	await new Promise<void>((r) => server.listen(0, r));
	const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
	const no = () => Promise.reject(new Error("unused"));
	try {
		const typed = createEmbedder({ provider: "http", model: "m", baseUrl, asymmetric: true }, no);
		await typed?.embed(["q"], "query");
		await typed?.embed(["d"]);
		const plain = createEmbedder({ provider: "http", model: "m", baseUrl }, no);
		await plain?.embed(["q"], "query");
		assert.deepEqual(
			seen.map((s) => [s.body.input_type, s.passthrough]),
			[
				["query", "true"],
				["passage", "true"],
				[undefined, undefined],
			],
		);
		assert.notEqual(typed?.id, plain?.id);
	} finally {
		server.close();
	}
});
