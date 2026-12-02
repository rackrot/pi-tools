import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { applyProposal } from "../src/apply.ts";
import { initWiki } from "../src/init.ts";
import { lintWiki } from "../src/lint.ts";
import { appendLog, concepts, LOG_KEEP, refreshIndexes, SECTION_OVER } from "../src/render.ts";
import { openWiki } from "../src/wiki.ts";

const newWiki = () => {
	const root = mkdtempSync(join(tmpdir(), "wiki-lint-"));
	mkdirSync(join(root, "Agent"));
	return openWiki({ enabled: true, root, agentDir: "Agent", name: "Wiki", maxPagesPerIngest: 2 });
};
const put = (dir: string, rel: string, text: string) => {
	mkdirSync(join(dir, rel, ".."), { recursive: true });
	writeFileSync(join(dir, rel), text);
};
const fm = (extra = "", title = "T") =>
	`---\ntype: topic\ntitle: ${title}\nconfidence: medium\nsources:\n  - { id: s1, resource: "https://x.dev" }\nverified: [{ by: "human:a", at: "2026-01-01" }]\n${extra}---\n\n`;
const summary = (dir: string) =>
	lintWiki(dir, new Date("2026-06-01T00:00:00Z")).findings.map(
		(f) => `${f.severity}:${f.rule}:${f.path}`,
	);

test("a wiki written by apply has no lint errors", async () => {
	const w = newWiki();
	await initWiki(w);
	const p = (path: string, type: string, body: string) => ({
		path,
		type,
		title: path,
		description: "d",
		tags: ["caching"],
		confidence: "medium",
		sources: [{ id: "s1", resource: "session:s#0-4" }],
		body,
	});
	const r = await applyProposal(
		w,
		{
			pages: [
				p("sources/s.md", "source", "# S\n\nFrom [topic](../topics/a.md).[^s1]\n"),
				p("topics/a.md", "topic", "# A\n\nSee [s](../sources/s.md).[^s1]\n"),
			],
		},
		{ sessionId: "s", entryCount: 10, model: "m", now: new Date("2026-03-05T10:00:00Z") },
	);
	assert.equal(r.status, "applied");
	assert.deepEqual(
		lintWiki(w.dir).findings.filter((f) => f.severity === "error"),
		[],
	);
});

test("each broken fixture reports its rule with the right severity", () => {
	const w = newWiki();
	put(w.dir, "topics/ok.md", `${fm()}# Ok\n\nSee [b](broken.md) and [o](orphan.md).\n`);
	put(w.dir, "topics/bad.md", `${fm()}Claim.[^zz]\n`);
	put(w.dir, "topics/orphan.md", fm());
	put(w.dir, "topics/old.md", fm('stale_after: "2026-01-01"\n'));
	put(w.dir, "topics/unlisted.md", fm());
	put(w.dir, "log.md", "---\ntype: topic\n---\n# Log\n");
	put(
		w.dir,
		"topics/index.md",
		"# Topics\n\n* [Ok](ok.md)\n* [Bad](bad.md)\n* [Orphan](orphan.md)\n* [Old](old.md)\n",
	);
	assert.deepEqual(summary(w.dir), [
		"error:reserved-frontmatter:log.md",
		"error:footnote-source:topics/bad.md",
		"error:index-incomplete:topics/index.md",
		"error:broken-link:topics/ok.md",
		"warn:orphan:topics/bad.md",
		"warn:orphan:topics/ok.md",
		"warn:orphan:topics/old.md",
		"warn:stale:topics/old.md",
		"warn:orphan:topics/unlisted.md",
	]);
});

test("schema violations are reported: a source without resource, a verified entry without at, a bad timestamp", () => {
	const w = newWiki();
	put(
		w.dir,
		"topics/x.md",
		'---\ntype: topic\nsources: [{ id: a }]\nverified: { by: "human:me" }\ngenerated: { by: m, at: "2026-06-30T14:00:00" }\n---\n\nBody\n',
	);
	const found = lintWiki(w.dir).findings.filter((f) => f.path === "topics/x.md");
	assert.deepEqual(
		found.map((f) => f.rule).filter((r) => !["orphan", "unverified", "single-source"].includes(r)),
		["source-resource", "okf-schema", "okf-schema"],
	);
});

test("index sections and log rotation stay valid OKF", () => {
	const w = newWiki();
	const n = SECTION_OVER + 5;
	for (let i = 0; i < n; i++)
		put(
			w.dir,
			`topics/p${i}.md`,
			`${fm("", `${i % 2 ? "Beta" : "Alpha"} ${i}`)}[a](p${(i + 1) % n}.md)\n`,
		);
	for (let d = 0; d < LOG_KEEP + 3; d++) {
		const day = new Date(Date.UTC(2024, 0, 1 + d)).toISOString().slice(0, 10);
		appendLog(w, day, [`* **Update**: ${d}`]);
	}
	appendLog(w, "2026-01-01", ["* **Update**: again"]);
	refreshIndexes(w);
	const index = readFileSync(join(w.dir, "topics/index.md"), "utf8");
	assert.match(index, /^## A$/m);
	assert.match(index, /^## B$/m);
	assert.equal(concepts(w).length, n);
	const log = readFileSync(join(w.dir, "log.md"), "utf8");
	assert.equal(log.match(/^## /gm)?.length, LOG_KEEP);
	assert.match(log, /^\* Older entries: \[2024\]\(log-2024\.md\)$/m);
	assert.ok(readdirSync(w.dir).includes("log-2024.md"));
	assert.deepEqual(
		lintWiki(w.dir).findings.filter((f) => f.severity === "error"),
		[],
	);
});

test("log rotation across years merges into existing archives without duplicates", () => {
	const w = newWiki();
	const day = (d: number) => new Date(Date.UTC(2023, 11, 29 + d)).toISOString().slice(0, 10);
	for (let d = 0; d < LOG_KEEP + 3; d++) appendLog(w, day(d), [`* **Update**: ${d}`]);
	for (let d = LOG_KEEP + 3; d < LOG_KEEP + 7; d++) appendLog(w, day(d), [`* **Update**: ${d}`]);
	appendLog(w, day(LOG_KEEP + 6), [`* **Update**: ${LOG_KEEP + 6}`]);
	const log = readFileSync(join(w.dir, "log.md"), "utf8");
	assert.equal(log.match(/^## /gm)?.length, LOG_KEEP);
	assert.match(log, /^\* Older entries: \[2024\]\(log-2024\.md\), \[2023\]\(log-2023\.md\)$/m);
	const y23 = readFileSync(join(w.dir, "log-2023.md"), "utf8");
	const y24 = readFileSync(join(w.dir, "log-2024.md"), "utf8");
	assert.equal(y23.match(/^## /gm)?.length, 3);
	assert.equal(y24.match(/^## /gm)?.length, 4);
	assert.equal(y24.match(/\*\*Update\*\*: 3$/gm)?.length, 1);
	assert.ok(y24.indexOf("## 2024-01-04") < y24.indexOf("## 2024-01-01"));
});
