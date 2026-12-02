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
