import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { configIssues, defaultMismatches } from "@rackrot/pi-core/config-schema";
import { parseChain, parseConfig, parseRef } from "../src/config.ts";
import { councilSchema } from "../src/config-schema.ts";
import { embedFiles } from "../src/files.ts";
import { sessionModelId, splitModel } from "../src/run.ts";

test("parseRef needs provider/model and keeps valid thinking", () => {
	assert.deepEqual(parseRef("a/b"), { model: "a/b", thinking: undefined });
	assert.deepEqual(parseRef({ model: "a/b", thinking: "high" }), {
		model: "a/b",
		thinking: "high",
	});
	assert.equal(parseRef("nomodel"), undefined);
	assert.equal(parseRef({ model: "a/b", thinking: "ultra" })?.thinking, undefined);
});

test("parseChain accepts one ref or an array, inheriting thinking", () => {
	assert.equal(parseChain("a/b").length, 1);
	assert.deepEqual(
		parseChain(["a/b", { model: "c/d", thinking: "low" }, "bad"], "high").map((r) => r.thinking),
		["high", "low"],
	);
	assert.deepEqual(parseChain(undefined), []);
});

test("defaults: both tools enabled, nothing configured", () => {
	const c = parseConfig(undefined);
	assert.equal(c.secondOpinion.enabled, true);
	assert.equal(c.secondOpinion.default, undefined);
	assert.deepEqual(c.council.presets, {});
	assert.equal(c.council.defaultPreset, "default");
	assert.equal(c.council.synthesizer.enabled, true);
});

test("second opinion options keep useWhen and default id to the model", () => {
	const c = parseConfig({
		secondOpinion: {
			model: "a/main",
			thinking: "high",
			models: [
				{ model: "b/big", useWhen: "hard math" },
				{ id: "fast", model: "c/fast" },
				{ model: "bad" },
			],
		},
	});
	assert.deepEqual(c.secondOpinion.default, { model: "a/main", thinking: "high" });
	assert.deepEqual(
		c.secondOpinion.options.map((o) => [o.id, o.useWhen]),
		[
			["b/big", "hard math"],
			["fast", ""],
		],
	);
});

test("presets drop councillors without a valid model and empty presets", () => {
	const c = parseConfig({
		council: {
			presets: {
				default: {
					useWhen: "x",
					councillors: { a: { model: ["p/m", "q/n"], prompt: "bugs" }, b: { model: "bad" } },
				},
				empty: { councillors: { z: {} } },
			},
			synthesizer: { model: "s/m", enabled: false },
		},
	});
	assert.deepEqual(Object.keys(c.council.presets), ["default"]);
	assert.deepEqual(Object.keys(c.council.presets.default.councillors), ["a"]);
	assert.equal(c.council.presets.default.councillors.a.chain.length, 2);
	assert.equal(c.council.synthesizer.enabled, false);
});

test("splitModel keeps slashes in the id", () => {
	assert.deepEqual(splitModel("openrouter/x/y"), { provider: "openrouter", id: "x/y" });
});

test("a session on a model alias falls back to the model that last answered", () => {
	const alias = { provider: "alias", id: "sonnet", api: "pi-virtual" };
	const reply = (provider: string, model: string) => ({
		type: "message",
		message: { role: "assistant", provider, model },
	});
	const branch = [reply("a", "old"), reply("b", "x/new"), { type: "message", message: {} }];
	assert.equal(sessionModelId(alias, branch), "b/x/new");
	assert.equal(sessionModelId(alias, []), undefined);
	assert.equal(sessionModelId({ provider: "p", id: "m", api: "openai" }, branch), "p/m");
});

test("embedFiles reports missing files and truncates", () => {
	assert.equal(embedFiles(undefined, ".", 10), "");
	assert.match(embedFiles(["nope.txt"], ".", 10), /error=/);
	assert.match(embedFiles(["package.json"], import.meta.dirname + "/..", 10), /truncated=/);
});

const schema = JSON.parse(
	readFileSync(new URL("../../core/schema/rackrot-config.schema.json", import.meta.url), "utf8"),
);

test("the council schema matches the parser: defaults, a real config and bad values", () => {
	assert.deepEqual(defaultMismatches(schema.properties.council, parseConfig({})), []);
	const block = councilSchema.council;
	const real = {
		secondOpinion: { model: "a/b", models: [{ id: "big", model: "p/m", useWhen: "hard" }] },
		council: {
			presets: {
				default: {
					councillors: { a: { model: ["p/m", { model: "q/n", thinking: "high" }], prompt: "x" } },
				},
			},
			synthesizer: { model: "p/m" },
		},
	};
	assert.deepEqual(configIssues(block, real, "global"), []);
	assert.ok(
		configIssues(block, { council: { presets: { d: { councillers: {} } } } }, "global").length,
	);
	assert.ok(configIssues(block, { secondOpinion: { model: "nomodel" } }, "global").length);
	assert.ok(configIssues(block, { council: { timeoutSeconds: 0 } }, "global").length);
});
