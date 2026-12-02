import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import type { Embedder } from "@rackrot/pi-core/retrieval";
import { ResearchDb } from "../src/db.ts";
import { parseEntry } from "../src/entry.ts";
import { searchResearch } from "../src/search.ts";
import { staleness } from "../src/stale.ts";
import { normalizeSubject } from "../src/subject.ts";

const NOW = new Date("2026-12-01T00:00:00Z");
const raw = (over: Record<string, unknown> = {}) => ({
	kind: "package",
	subject: "npm:zod",
	title: "zod",
	summary: "Schema validation for TypeScript",
	findings: "Zod validates data at runtime and infers types.",
	sources: [{ url: "https://zod.dev", title: "docs" }],
	version: "3.22.4",
	...over,
});
const entry = (over: Record<string, unknown> = {}, now = NOW) => parseEntry(raw(over), now);

test("upsert replaces one row per scope and subject, clears a changed embedding, and isolates projects", () => {
	const db = new ResearchDb(":memory:");
	const a = db.upsert(entry(), "/a");
	db.setEmbedding(a.id, "m", [1, 0]);
	// Same content again keeps the vector; changed content drops it.
	db.upsert(entry(), "/a");
	assert.equal(db.pendingEmbeddings({ projectRoot: "/a" }, "m").length, 0);
	const again = db.upsert(entry({ summary: "Different summary" }), "/a");
	assert.equal(again.id, a.id);
	assert.equal(again.created, false);
	assert.equal(again.previous?.summary, "Schema validation for TypeScript");
	assert.equal(db.list({ projectRoot: "/a" }).length, 1);
	assert.equal(db.pendingEmbeddings({ projectRoot: "/a" }, "m").length, 1);

	// A project entry is seen only from its own project, and shadows the global one.
	db.upsert(entry({ scope: "project", version: "4.0.0" }), "/a");
	db.upsert(entry({ subject: "npm:other", scope: "project", title: "other" }), "/b");
	assert.deepEqual(
		db
			.list({ projectRoot: "/a" })
			.map((e) => e.subject)
			.sort(),
		["npm:zod", "npm:zod"],
	);
	assert.equal(db.bySubject({ projectRoot: "/a" }, "npm:zod")?.version, "4.0.0");
	assert.equal(db.bySubject({ projectRoot: "/b" }, "npm:zod")?.version, "3.22.4");
});

test("a database from a newer schema is refused", () => {
	const dir = mkdtempSync(join(tmpdir(), "research-"));
	const path = join(dir, "r.sqlite");
	const raw = new DatabaseSync(path);
	raw.exec("PRAGMA user_version = 99");
	raw.close();
	assert.throws(() => new ResearchDb(path), /newer than this package/);
});

test("search answers from BM25 when the embedder fails, and odd query text cannot break it", async () => {
	const db = new ResearchDb(":memory:");
	db.upsert(entry(), "/a");
	db.upsert(
		entry({
			subject: "npm:@scope/pkg",
			title: "scoped",
			summary: "Unrelated",
			findings: "Something else",
		}),
		"/a",
	);
	const embedder: Embedder = {
		id: "x",
		embed: async () => {
			throw new Error("model offline");
		},
	};
	const r = await searchResearch(
		{ db, embedder },
		{ projectRoot: "/a" },
		'runtime validation NEAR/ "@scope/pkg',
		{
			limit: 5,
			now: NOW,
		},
	);
	assert.ok(r.hits.some((h) => h.subject === "npm:zod"));
	assert.match(r.errors[0], /embedding: model offline/);
});

test("staleness: age, major version, 0.x minor, unversioned, prerelease and an old check", () => {
	const base = {
		researchedAt: "2026-11-20T00:00:00Z",
		ttlDays: 90,
		version: "3.22.4",
		latestVersion: null,
		checkedAt: null,
	};
	const s = (over: object, asked?: string) => staleness({ ...base, ...over }, NOW, asked);
	assert.equal(s({}).stale, false);
	assert.equal(s({ researchedAt: "2026-06-01T00:00:00Z" }).reasons[0], "age: 183d old, ttl 90d");
	assert.equal(s({}, "4.1.0").stale, true);
	assert.equal(s({}, "3.25.0").stale, false);
	assert.equal(s({ version: "0.4.1" }, "0.5.0").stale, true);
	assert.equal(s({ version: "0.4.1" }, "0.4.9").stale, false);
	assert.equal(s({ version: "0.0.3" }, "0.0.4").stale, true);
	assert.equal(s({ version: "unversioned" }, "9.0.0").stale, false);
	assert.equal(s({ version: "v3.22.4" }, "4.0.0-beta.1").stale, true);
	// A stored latest version counts while recent, and only as a note once it is old.
	const recent = { latestVersion: "4.6.7", checkedAt: "2026-11-28T00:00:00Z" };
	assert.match(s(recent).reasons[0], /latest 4\.6\.7 \(checked 3d ago\)/);
	assert.equal(s({ latestVersion: "4.6.7", checkedAt: "2026-09-01T00:00:00Z" }).stale, false);
	// Regression: lagging registry data older than what we researched is not "behind".
	assert.equal(s({ latestVersion: "2.0.0", checkedAt: "2026-11-28T00:00:00Z" }).stale, false);
	assert.match(
		s({ latestVersion: "3.25.0", checkedAt: "2026-11-28T00:00:00Z" }).notes[0],
		/newer minor\/patch/,
	);
});

test("recording validates subjects, versions, sources and text before anything is stored", () => {
	assert.equal(normalizeSubject("PyPI:Foo_Bar.baz"), "pypi:foo-bar-baz");
	assert.equal(normalizeSubject("npm:Zod"), "npm:zod");
	assert.throws(() => normalizeSubject("npm:.."), /invalid subject/);
	assert.throws(() => normalizeSubject("go:github.com/a/../b"), /invalid subject/);
	assert.throws(() => normalizeSubject("gh:owner"), /invalid subject/);
	assert.throws(() => entry({ version: undefined }), /version is required/);
	assert.equal(entry({ version: "unversioned" }).version, "unversioned");
	assert.throws(() => entry({ sources: [] }), /sources is required/);
	assert.throws(() => entry({ sources: [{ url: "javascript:alert(1)" }] }), /http\(s\)/);
	assert.throws(() => entry({ kind: "topic" }), /needs a topic: subject/);
	assert.throws(() => entry({ kind: "package", subject: "topic:orm" }), /registry subject/);
	assert.throws(() => entry({ summary: "x".repeat(401) }), /limit is 400/);
	const clean = entry({
		title: "ze\u001b[31mro\u0007 d",
		researched: "ignored",
		researchedAt: "1999-01-01",
	});
	assert.equal(clean.title, "zero d");
	assert.equal(clean.researchedAt, NOW.toISOString());
	assert.equal(clean.sources[0].accessedAt, NOW.toISOString());
});
