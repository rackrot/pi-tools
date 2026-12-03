import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { render } from "../../../scripts/build-config-schema.ts";
import { checkConfig, migrateConfig } from "../src/config-check.ts";
import { configIssues } from "../src/config-schema.ts";
import { coreSchema } from "../src/config-schema-core.ts";
import { DEFAULT_DECISION } from "../src/decision.ts";
import { DEFAULT_EMBEDDING, DEFAULT_RERANKER } from "../src/retrieval.ts";
import { DEFAULT_RETRIEVAL, resolveRetrieval, retrievalSection } from "../src/retrieval-config.ts";

const file = new URL("../schema/rackrot-config.schema.json", import.meta.url);
const schema = JSON.parse(readFileSync(file, "utf8"));

test("the committed schema is what the fragments generate", () => {
	assert.equal(readFileSync(file, "utf8"), render());
});

test("a typo at depth, a wrong type and a project-layer global-only key are all reported", () => {
	const data = {
		$schema: "file:///x",
		retrieval: { embedding: { provider: "onnx", modle: "x" }, decision: { threshold: 2 } },
		usage: { enabled: "yes" },
	};
	const global = configIssues(schema, data, "global");
	assert.ok(
		global.some((l) => l.startsWith("/retrieval/embedding")),
		global.join("\n"),
	);
	assert.ok(global.some((l) => l.startsWith("/retrieval/decision/threshold")));
	assert.ok(global.some((l) => l.startsWith("/usage/enabled")));
	assert.ok(!global.some((l) => l.includes("$schema")));
	assert.ok(
		configIssues(schema, { retrieval: {} }, "project").includes(
			"/retrieval: global config only; ignored here",
		),
	);
	assert.deepEqual(configIssues(schema, { retrieval: {} }, "global"), []);
});

test("the schema's defaults and the example are what the parser resolves", () => {
	const r = (
		coreSchema.retrieval as {
			properties: Record<string, { properties: Record<string, { default?: unknown }> }>;
		}
	).properties;
	assert.equal(r.embedding.properties.model.default, DEFAULT_EMBEDDING.model);
	assert.equal(r.reranker.properties.provider.default, DEFAULT_RERANKER.provider);
	assert.equal(r.decision.properties.threshold.default, DEFAULT_DECISION.threshold);
	assert.deepEqual(resolveRetrieval(), DEFAULT_RETRIEVAL);
	assert.deepEqual(configIssues(schema, retrievalSection.example, "global"), []);
});

test("checkConfig reports unknown keys once, with the file, and flags project-layer global-only keys", () => {
	const base = mkdtempSync(join(tmpdir(), "cfg-check-"));
	const agentDir = join(base, "agent");
	const cwd = join(base, "proj");
	mkdirSync(join(agentDir, "rackrot"), { recursive: true });
	mkdirSync(join(cwd, ".pi"), { recursive: true });
	writeFileSync(
		join(agentDir, "rackrot", "config.jsonc"),
		'{ // c\n "memory": { "autoInjct": true }, "usage": { "enabled": false } }',
	);
	writeFileSync(
		join(cwd, ".pi", "rackrot.json"),
		'{ "retrieval": {}, "wiki": { "enabled": true } }',
	);
	const { files, problems } = checkConfig(cwd, agentDir);
	assert.equal(files.length, 2);
	assert.deepEqual(
		problems.map((p) => p.slice(base.length + 1)),
		[
			"agent/rackrot/config.jsonc: /memory/autoInjct: unknown key",
			"proj/.pi/rackrot.json: /retrieval: global config only; ignored here",
		],
	);
	assert.deepEqual(checkConfig(join(base, "none"), join(base, "none")).problems, []);
});

test("migrateConfig lists unknown keys without touching the files, then drops them and keeps the rest", () => {
	const base = mkdtempSync(join(tmpdir(), "cfg-migrate-"));
	const agentDir = join(base, "agent");
	mkdirSync(join(agentDir, "rackrot"), { recursive: true });
	const file = join(agentDir, "rackrot", "config.jsonc");
	const text =
		'{\n "modelAliases": { "a": ["x/y"] },\n "memory": { "autoInjct": true },\n // keep\n "usage": { "enabled": false }\n}\n';
	writeFileSync(file, text);
	assert.deepEqual(
		migrateConfig(base, false, agentDir).map((l) => l.slice(base.length + 1)),
		["agent/rackrot/config.jsonc: /modelAliases", "agent/rackrot/config.jsonc: /memory/autoInjct"],
	);
	assert.equal(readFileSync(file, "utf8"), text);
	migrateConfig(base, true, agentDir);
	const after = readFileSync(file, "utf8");
	assert.match(after, /\/\/ keep/);
	assert.doesNotMatch(after, /modelAliases|autoInjct/);
	assert.match(after, /"enabled": false/);
	assert.deepEqual(migrateConfig(base, false, agentDir), []);
});
