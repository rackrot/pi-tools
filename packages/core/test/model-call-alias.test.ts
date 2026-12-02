import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { callModel } from "../src/model-call.ts";

const dir = mkdtempSync(join(tmpdir(), "alias-"));
process.env.PI_CODING_AGENT_DIR = dir;
mkdirSync(join(dir, "rackrot"), { recursive: true });

const msg = (text: string, errorMessage?: string) => ({
	result: async () => ({
		stopReason: errorMessage ? "error" : "stop",
		errorMessage,
		content: [{ type: "text", text }],
	}),
});

function registry(fail: string[]) {
	const called: string[] = [];
	const models = ["a/m", "b/m"].map((e) => ({ provider: e.split("/")[0], id: "m", api: "x" }));
	return {
		called,
		modelRegistry: {
			find: (p: string, i: string) => models.find((m) => m.provider === p && m.id === i),
			getAvailable: () => models,
			streamSimple: (m: { provider: string }) => {
				called.push(m.provider);
				return fail.includes(m.provider)
					? msg("", "usage limit reached for plan")
					: msg(`ok ${m.provider}`);
			},
		},
	};
}
const o = { system: "s", prompt: "p", timeoutSeconds: 5 };
writeFileSync(
	join(dir, "rackrot", "config.json"),
	JSON.stringify({ modelAliases: { fast: ["a/m", "b/m"] } }),
);

test("alias resolves to its first concrete entry", async () => {
	const r = registry([]);
	const out = await callModel(r as never, { model: "alias/fast" }, o);
	assert.equal(out.text, "ok a");
	assert.deepEqual(r.called, ["a"]);
});

test("alias fails over when the first entry is out of usage", async () => {
	const r = registry(["a"]);
	const out = await callModel(r as never, { model: "alias/fast" }, o);
	assert.equal(out.text, "ok b");
	assert.deepEqual(r.called, ["a", "b"]);
});
