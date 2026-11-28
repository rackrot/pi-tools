import assert from "node:assert/strict";
import test from "node:test";
import { createDecider, DEFAULT_DECISION, parseDecision } from "../src/decision.ts";

const load = (answers: Record<string, { noul: number }>) => ({
	typesafe: async () => ({
		TypeSafeClient: class {
			async systemOne(req: { questions: Record<string, unknown> }) {
				assert.deepEqual(Object.keys(req.questions), ["a", "b"]);
				return { answers };
			}
		},
	}),
	laya: async () => {
		throw new Error("unused");
	},
});

test("decider returns a probability per question and rejects a missing answer", async () => {
	const cfg = { ...DEFAULT_DECISION, enabled: true };
	const ok = createDecider(cfg, load({ a: { noul: 0.9 }, b: { noul: 0.1 } }));
	assert.deepEqual(await ok?.ask({}, { a: "?", b: "?" }), { a: 0.9, b: 0.1 });
	const bad = createDecider(cfg, load({ a: { noul: 0.9 } }));
	await assert.rejects(
		() => bad?.ask({}, { a: "?", b: "?" }) as Promise<unknown>,
		/no answer for b/,
	);
	assert.equal(createDecider(DEFAULT_DECISION, load({})), undefined);
});

test("parseDecision keeps valid fields only", () => {
	assert.deepEqual(parseDecision({ enabled: true, threshold: 2, provider: "x", model: "m" }), {
		enabled: true,
		model: "m",
	});
});
