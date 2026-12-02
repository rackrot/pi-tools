import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join, posix } from "node:path";
import { test } from "node:test";
import { drainQueue, readFailed, readQueue } from "../src/drain.ts";
import type { IngestDeps } from "../src/ingest.ts";
import { initWiki } from "../src/init.ts";
import { enqueue, openWiki, readState } from "../src/wiki.ts";

const SECRET = "AKIAABCDEFGHIJKLMNOP";

function setup() {
	const root = mkdtempSync(join(tmpdir(), "wiki-ingest-"));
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
	return { root, w };
}

/** A session file with `users` user messages, one per two entries; the first carries a secret. */
function session(root: string, id: string, at: string, w: ReturnType<typeof openWiki>) {
	const file = join(root, `${id}.jsonl`);
	const entries = [{ type: "session", id }];
	for (let i = 0; i < 3; i++) {
		const text = i === 0 ? `use key ${SECRET} to deploy` : `message ${i}`;
		entries.push({ type: "message", message: { role: "user", content: text } } as never);
		entries.push({ type: "message", message: { role: "assistant", content: `ok ${i}` } } as never);
	}
	writeFileSync(file, entries.map((e) => JSON.stringify(e)).join("\n"));
	enqueue(w, { id, file, cwd: root, at });
}

const proposal = (id: string, resource = `session:${id}#0-4`) => ({
	pages: [
		{
			path: `sources/${id}.md`,
			type: "source",
			title: `Session ${id}`,
			description: "Deployment discussion.",
			tags: ["deploy"],
			confidence: "medium",
			sources: [{ id: "s1", resource, title: "Session" }],
			body: `# Session\n\nDeploys use a key.[^s1]\n`,
		},
	],
});

const snapshot = (dir: string): Record<string, string> => {
	const out: Record<string, string> = {};
	const walk = (rel: string) => {
		for (const e of readdirSync(join(dir, rel), { withFileTypes: true })) {
			const p = posix.join(rel, e.name);
			if (e.isDirectory()) walk(p);
			else out[p] = readFileSync(join(dir, p), "utf8");
		}
	};
	walk("");
	return out;
};

const deps = (replies: unknown[], prompts: string[] = []): IngestDeps => ({
	modelName: "test/model",
	now: new Date("2026-03-05T10:00:00Z"),
	model: async (_s, p) => {
		prompts.push(p);
		return JSON.stringify(replies[Math.min(prompts.length - 1, replies.length - 1)]);
	},
});

test("ingest redacts secrets before the model, applies the proposal and dequeues", async () => {
	const { root, w } = setup();
	await initWiki(w);
	session(root, "sess-1", "2026-03-05T09:00:00Z", w);
	const prompts: string[] = [];
	const r = await drainQueue(w, deps([proposal("sess-1")], prompts));
	assert.equal(r.processed, 1);
	assert.equal(prompts.length, 1);
	assert.ok(prompts[0].includes("[redacted]"));
	assert.ok(!prompts[0].includes(SECRET));
	assert.ok(readState(w).processed["sess-1"]);
	assert.deepEqual(readQueue(w), []);
	const page = readFileSync(join(w.dir, "sources/sess-1.md"), "utf8");
	assert.match(page, /^type: source$/m);
	assert.match(readFileSync(join(w.dir, "index.md"), "utf8"), /sources\/sess-1\.md/);
});

test("a rejected proposal is retried with the reasons; two bad ones fail the session with no writes", async () => {
	const { root, w } = setup();
	await initWiki(w);
	session(root, "sess-1", "2026-03-05T09:00:00Z", w);
	const prompts: string[] = [];
	await drainQueue(
		w,
		deps([proposal("sess-1", "session:sess-1#0-99"), proposal("sess-1")], prompts),
	);
	assert.equal(prompts.length, 2);
	assert.match(prompts[1], /outside the session's \d+ entries/);
	assert.ok(readState(w).processed["sess-1"]);

	session(root, "sess-2", "2026-03-05T09:30:00Z", w);
	const before = snapshot(w.dir);
	const bad = proposal("sess-2", "session:sess-2#0-99");
	const r = await drainQueue(w, deps([bad]));
	assert.match(r.lines.join("\n"), /failed/);
	assert.match(readFailed(w)["sess-2"].reasons.join(), /outside/);
	assert.deepEqual(readQueue(w), []);
	const after = snapshot(w.dir);
	delete after[".pi-wiki/failed.json"];
	delete after[".pi-wiki/queue.json"];
	delete before[".pi-wiki/queue.json"];
	assert.deepEqual(after, before);
});

test("budget leaves later sessions queued; dry-run writes nothing", async () => {
	const { root, w } = setup();
	await initWiki(w);
	session(root, "sess-1", "2026-03-05T09:00:00Z", w);
	session(root, "sess-2", "2026-03-05T09:30:00Z", w);
	const before = snapshot(w.dir);
	const prompts: string[] = [];
	const dry = await drainQueue(w, deps([proposal("sess-1")], prompts), { dryRun: true });
	assert.equal(prompts.length, 0);
	assert.match(dry.lines.join("\n"), /would ingest/);
	assert.deepEqual(snapshot(w.dir), before);

	const r = await drainQueue(w, deps([proposal("sess-1")], prompts), { maxChars: 10 });
	assert.equal(r.processed, 1);
	assert.deepEqual(
		readQueue(w).map((q) => q.id),
		["sess-2"],
	);
	assert.equal(r.left, 1);
});

test("a missing session file is dropped, unless another host wrote it", async () => {
	const { root, w } = setup();
	await initWiki(w);
	enqueue(w, { id: "gone", file: join(root, "nope.jsonl"), host: hostname(), cwd: root, at: "1" });
	enqueue(w, { id: "elsewhere", file: "/other/s.jsonl", host: "another-host", cwd: root, at: "2" });
	await drainQueue(w, deps([], []));
	assert.deepEqual(
		readQueue(w).map((q) => q.id),
		["elsewhere"],
	);
	assert.ok(readFailed(w).gone);
	assert.equal(readFailed(w).elsewhere, undefined);
});
