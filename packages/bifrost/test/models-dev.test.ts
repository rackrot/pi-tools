import assert from "node:assert/strict";
import { mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadModelsDev } from "../src/models-dev.ts";

const raw = { anthropic: { models: { "claude-x": { limit: { context: 123 } } } } };
const dir = () => mkdtempSync(join(tmpdir(), "bifrost-dev-"));
let calls = 0;
const noFetch = (async () => {
	calls++;
	throw new Error("fetched");
}) as unknown as typeof fetch;

test("a readable snapshot is used and models.dev is not requested; a broken one falls back to the fetch", async () => {
	const d = dir();
	const snapshotPath = join(d, "snap.json");
	writeFileSync(snapshotPath, JSON.stringify(raw));
	const index = await loadModelsDev(join(d, "cache.json"), { snapshotPath, fetchFn: noFetch });
	assert.equal(index["anthropic/claude-x"]?.contextWindow, 123);
	assert.equal(calls, 0);

	writeFileSync(snapshotPath, "not json");
	let fetched = 0;
	const fetchFn = (async () => {
		fetched++;
		return Response.json(raw);
	}) as unknown as typeof fetch;
	const fallback = await loadModelsDev(join(d, "cache2.json"), {
		snapshotPath,
		offline: false,
		fetchFn,
	});
	assert.equal(fetched, 1);
	assert.equal(fallback["anthropic/claude-x"]?.contextWindow, 123);
});

test("offline never fetches: it returns the cache, even a stale one, else nothing", async () => {
	const d = dir();
	assert.deepEqual(
		await loadModelsDev(join(d, "none.json"), { offline: true, fetchFn: noFetch }),
		{},
	);
	const cachePath = join(d, "cache.json");
	writeFileSync(cachePath, JSON.stringify({ "anthropic/claude-x": { contextWindow: 7 } }));
	const old = new Date(Date.now() - 3 * 24 * 3600_000);
	utimesSync(cachePath, old, old);
	const index = await loadModelsDev(cachePath, { offline: true, fetchFn: noFetch });
	assert.equal(index["anthropic/claude-x"]?.contextWindow, 7);
	assert.equal(calls, 0);
});
