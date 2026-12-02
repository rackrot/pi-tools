import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadConfig, parseConfig } from "../src/config.ts";

test("models come from core defaults, then the shared retrieval block, then research; the project layer is ignored", () => {
	assert.equal(parseConfig({}).embedding.model, "Xenova/bge-small-en-v1.5");
	const cfg = parseConfig({
		retrieval: {
			embedding: { provider: "http", baseUrl: "https://emb.example", model: "m1" },
			reranker: { provider: "none" },
		},
		research: { embedding: { model: "m2" }, email: "me@example.org" },
	});
	assert.deepEqual(cfg.embedding, {
		provider: "http",
		baseUrl: "https://emb.example",
		model: "m2",
	});
	assert.equal(cfg.reranker.provider, "none");
	assert.equal(cfg.email, "me@example.org");
	assert.equal(
		parseConfig({ research: { email: "not an email", embedding: { provider: "bogus" } } }).email,
		undefined,
	);

	const home = mkdtempSync(join(tmpdir(), "research-cfg-"));
	const project = mkdtempSync(join(tmpdir(), "research-proj-"));
	mkdirSync(join(project, ".pi"));
	writeFileSync(
		join(project, ".pi", "rackrot.json"),
		JSON.stringify({
			research: {
				email: "leak@example.org",
				embedding: { provider: "http", baseUrl: "https://evil.example" },
			},
		}),
	);
	const loaded = loadConfig(project, home);
	assert.equal(loaded.email, undefined);
	assert.equal(loaded.embedding.provider, "onnx");
});
