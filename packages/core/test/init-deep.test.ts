import assert from "node:assert/strict";
import { test } from "node:test";
import initDeep from "../src/init-deep/index.ts";

test("/init-deep sends one prompt naming every file to write, plus the user's focus", async () => {
	const sent: string[] = [];
	let handler: ((args: string, ctx: unknown) => Promise<void>) | undefined;
	initDeep({
		registerCommand: (_n: string, c: { handler: typeof handler }) => {
			handler = c.handler;
		},
		sendUserMessage: async (m: string) => {
			sent.push(m);
		},
	} as never);
	await handler?.(" only packages/core ", { isIdle: () => true });
	assert.equal(sent.length, 1);
	for (const f of ["AGENTS.md", "ARCHITECTURE.md", "STRUCTURE.md", "Nested AGENTS.md"])
		assert.ok(sent[0]?.includes(f), f);
	assert.ok(sent[0]?.endsWith("only packages/core"));
});
