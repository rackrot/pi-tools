import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { applyProposal } from "../src/apply.ts";
import type { IngestDeps } from "../src/ingest.ts";
import { initWiki } from "../src/init.ts";
import { synthesizeWiki } from "../src/synthesize.ts";
import { openWiki } from "../src/wiki.ts";

const source = (id: string) => ({
	path: `sources/${id}.md`,
	type: "source",
	title: `Session ${id}`,
	description: "Caching discussion.",
	tags: ["caching"],
	confidence: "medium",
	sources: [{ id: "s1", resource: `session:${id}#0-1` }],
	body: `Chose Redis for caching.[^s1]\n`,
});

async function setup() {
	const root = mkdtempSync(join(tmpdir(), "wiki-synth-"));
	const git = (...a: string[]) => execFileSync("git", ["-C", root, ...a], { encoding: "utf8" });
	git("init", "-q", "-b", "main");
	git("config", "user.email", "t@t");
	git("config", "user.name", "t");
	mkdirSync(join(root, "Agent"));
	const w = openWiki({
		enabled: true,
		root,
		agentDir: "Agent",
		name: "Wiki",
		maxPagesPerIngest: 5,
	});
	await initWiki(w);
	for (const id of ["a", "b"])
		await applyProposal(w, { pages: [source(id)] }, { sessionId: id, entryCount: 2, model: "m" });
	return { w, git };
}

const deps = (reply: unknown, calls: string[]): IngestDeps => ({
	modelName: "test/model",
	model: async (_s, p) => {
		calls.push(p);
		return JSON.stringify(reply);
	},
});

const topic = {
	path: "topics/caching.md",
	type: "topic",
	title: "Caching",
	description: "How the project caches.",
	tags: ["caching"],
	confidence: "medium",
	sources: [
		{ id: "a", resource: "session:a" },
		{ id: "b", resource: "session:b" },
	],
	body: "Redis is the cache.[^a][^b] See [session a](../sources/a.md).\n",
};

test("synthesis promotes a recurring subject to a topic and is skipped while sources are unchanged", async () => {
	const { w, git } = await setup();
	const calls: string[] = [];
	const r = await synthesizeWiki(w, deps({ pages: [topic] }, calls));
	assert.match(r.lines.join(), /wrote 1 page/);
	assert.match(readFileSync(join(w.dir, "topics/caching.md"), "utf8"), /^type: topic$/m);
	assert.match(readFileSync(join(w.dir, "log.md"), "utf8"), /Added .*Caching.* from synthesis/);
	assert.match(git("log", "-1", "--format=%s"), /wiki: synthesize \(1 page\)/);
	assert.match(calls[0], /### sources\/a\.md \(session: a\)/);

	await synthesizeWiki(w, deps({ pages: [topic] }, calls));
	assert.equal(calls.length, 1);
});

test("synthesis cannot write or change source pages", async () => {
	const { w } = await setup();
	const before = readFileSync(join(w.dir, "sources/a.md"), "utf8");
	const r = await synthesizeWiki(w, deps({ pages: [source("a")] }, []));
	assert.match(r.lines.join(), /synthesis may not write source pages/);
	assert.equal(readFileSync(join(w.dir, "sources/a.md"), "utf8"), before);
});
