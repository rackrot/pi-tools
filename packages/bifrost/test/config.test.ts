import assert from "node:assert/strict";
import { test } from "node:test";
import { configIssues } from "@rackrot/pi-core/config-schema";
import { parseConfig } from "../src/config.ts";
import { bifrostSchema } from "../src/config-schema.ts";

test("unconfigured without a base URL; the key variable defaults; the block is global only", () => {
	assert.equal(parseConfig({ bifrost: { apiKeyEnv: "X" } }), undefined);
	const c = parseConfig({
		bifrost: { baseUrl: "https://g.example/", models: { "a/b": {}, bad: 1 } },
	});
	assert.equal(c?.baseUrl, "https://g.example");
	assert.equal(c?.apiKeyEnv, "BIFROST_VK");
	assert.deepEqual(Object.keys(c?.models ?? {}), ["a/b"]);
	const block = bifrostSchema.bifrost;
	assert.ok(configIssues(block, { baseUrl: "https://g.example" }, "project").length);
	assert.equal(configIssues(block, { baseUrl: "https://g.example" }, "global").length, 0);
	assert.ok(configIssues(block, { models: { "a/b": { type: "embedding" } } }, "global").length);
});
