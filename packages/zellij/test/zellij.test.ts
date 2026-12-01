import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

// Stub `zellij` on PATH that logs its calls; `new-pane` prints a pane id.
const dir = mkdtempSync(join(tmpdir(), "pi-zellij-"));
const log = join(dir, "calls.log");
writeFileSync(
	join(dir, "zellij"),
	`#!/bin/sh\necho "$@" >> ${log}\ncase "$1" in --version) echo "zellij 0.46.1";; action) [ "$2" = new-pane ] && echo terminal_7;; esac\n`,
);
chmodSync(join(dir, "zellij"), 0o755);
process.env.PATH = `${dir}:${process.env.PATH}`;
process.env.ZELLIJ = "0";

const { default: extension } = await import("../src/index.ts");

const handlers = new Map<string, (d: unknown) => void>();
const events = {
	on(ch: string, fn: (d: unknown) => void) {
		handlers.set(ch, fn);
		return () => handlers.delete(ch);
	},
	emit(ch: string, d: unknown) {
		handlers.get(ch)?.(d);
	},
};
let shutdown: () => Promise<void> = async () => {};
extension({ events, on: (_: string, fn: () => Promise<void>) => (shutdown = fn) } as never);

const output = join(dir, "a1.output");
writeFileSync(output, "");
(globalThis as Record<symbol, unknown>)[Symbol.for("pi-subagents:manager")] = {
	getRecord: (id: string) => (id === "a1" ? { outputFile: output } : undefined),
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const calls = () => readFileSync(log, "utf8");

test("opens a pane for a top-level agent only, forwards viewer commands, closes on shutdown", async () => {
	events.emit("subagents:created", { id: "nested" });
	events.emit("subagents:created", { id: "a1" });
	await sleep(500);
	assert.match(calls(), /new-pane .*subagent a1/);
	assert.doesNotMatch(calls(), /nested/);

	const steered: unknown[] = [];
	events.on("subagents:rpc:steer", (p) => {
		const { requestId, message } = p as { requestId: string; message: string };
		steered.push(message);
		events.emit(`subagents:rpc:steer:reply:${requestId}`, { success: true });
	});
	writeFileSync(join(dir, "a1.ctl"), `${JSON.stringify({ type: "steer", message: "hi" })}\n`, {
		flag: "a",
	});
	await sleep(600);
	assert.deepEqual(steered, ["hi"]);

	await shutdown();
	assert.match(calls(), /close-pane --pane-id terminal_7/);
});
