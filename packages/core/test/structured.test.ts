import assert from "node:assert/strict";
import { test } from "node:test";
import { Type } from "typebox";
import { normalizeOkf, okfErrors } from "../src/okf.ts";
import { structuredCall } from "../src/structured.ts";

const Answer = Type.Object({ n: Type.Integer({ minimum: 1 }) });

function registry(replies: { args?: unknown; text?: string }[]) {
	const contexts: { systemPrompt: string; messages: { content: string }[]; tools: unknown[] }[] =
		[];
	return {
		contexts,
		modelRegistry: {
			find: () => ({ provider: "a", id: "m", api: "x" }),
			streamSimple: (_m: unknown, c: (typeof contexts)[number]) => {
				contexts.push(c);
				const r = replies[contexts.length - 1];
				const content = [
					...(r.text ? [{ type: "text", text: r.text }] : []),
					...(r.args ? [{ type: "toolCall", name: "submit", arguments: r.args }] : []),
				];
				return { result: async () => ({ stopReason: "stop", content }) };
			},
		},
	};
}
const o = { system: "s", prompt: "p", timeoutSeconds: 5 };

test("a rejected answer is sent back with its errors and the schema, then accepted", async () => {
	const r = registry([{ args: { n: 0 } }, { text: 'sure: {"n": 2}' }]);
	const out = await structuredCall(r as never, { model: "a/m" }, o, Answer);
	assert.deepEqual(out.value, { n: 2 });
	assert.equal(out.attempts, 2);
	assert.ok(r.contexts[0].tools.length === 1);
	const retry = r.contexts[1].messages[0].content;
	assert.match(retry, /\/n: must be >= 1/);
	assert.match(retry, /"minimum":1/);
});

test("gives up after the retries and reports the last errors", async () => {
	const r = registry([{ args: { n: 0 } }, { args: { n: 0 } }, { args: { n: 0 } }]);
	const out = await structuredCall(r as never, { model: "a/m" }, o, Answer);
	assert.equal(out.value, undefined);
	assert.equal(r.contexts.length, 3);
	assert.equal(out.errors.length, 1);
});

test("OKF read is lenient, write is strict", () => {
	const raw = {
		type: "Note",
		tags: "one, two",
		x_other: 1,
		sources: [{ title: "no resource" }],
		title: null,
	};
	const { fm, warnings } = normalizeOkf(raw);
	assert.deepEqual(fm.tags, ["one, two"]);
	assert.equal(fm.sources, undefined);
	assert.equal(warnings.length, 1);
	assert.deepEqual(okfErrors(fm), []);
	assert.equal(okfErrors({ type: "Note", stale_after: "2026-06-30T14:00:00" }).length > 0, true);
});
