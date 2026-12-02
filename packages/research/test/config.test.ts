import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { configIssues, defaultMismatches } from "@rackrot/pi-core/config-schema";
import { loadConfig, parseConfig } from "../src/config.ts";
import { researchSchema } from "../src/config-schema.ts";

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

const schema = JSON.parse(
	readFileSync(new URL("../../core/schema/rackrot-config.schema.json", import.meta.url), "utf8"),
);

test("the research schema matches the parser: defaults and a real block", () => {
	assert.deepEqual(defaultMismatches(schema.properties.research, parseConfig({})), []);
	const block = researchSchema.research;
	assert.deepEqual(
		configIssues(
			block,
			{ email: "a@b.co", check: { schedule: "daily", scheduleTime: "04:30" } },
			"global",
		),
		[],
	);
	assert.ok(configIssues(block, { check: { scheduleTime: "25:00" } }, "global").length);
});
