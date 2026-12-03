import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyToolCall, failureDetail } from "../src/usage/classify.ts";
import {
	closeUsage,
	openUsage,
	record,
	registerCatalogSource,
	UsageDb,
	writeCatalog,
} from "../src/usage/db.ts";
import { report } from "../src/usage/report.ts";

test("only SKILL.md reads become skill events", () => {
	const ok = { ok: true, durationMs: 5 };
	assert.deepEqual(
		classifyToolCall("read", { path: "/x/skills/seo/SKILL.md" }, ok).map((e) => [e.kind, e.name]),
		[["skill", "seo"]],
	);
	assert.deepEqual(classifyToolCall("read", { path: "/x/README.md" }, ok), []);
});

test("report lists never-used catalog items and skills offered by search vs loaded after", () => {
	const u = new UsageDb(":memory:");
	const now = Date.now();
	u.touchCatalog([
		{ kind: "agent", name: "Explore" },
		{ kind: "tool", name: "read" },
		{ kind: "tool", name: "gitignore" },
		{ kind: "skill", name: "seo" },
		{ kind: "skill", name: "readme" },
	]);
	const s = { sessionId: "s1" };
	u.add({ kind: "tool", name: "read", ok: true, durationMs: 3 }, s);
	u.add({ kind: "agent", name: "explore" }, s);
	u.add({ kind: "search", name: "skill_search", detail: { offered: ["seo", "readme"] } }, s, now);
	u.add({ kind: "skill", name: "seo", detail: { trigger: "read" } }, s, now + 1);
	const text = report(u.db, 30, now + 10);
	assert.match(text, /never used: gitignore/);
	assert.match(text, /agents \(1\/1 used\)/);
	assert.match(text, /seo {2}offered 1, loaded after 1/);
	assert.match(text, /readme {2}offered 1, loaded after 0/);
});

test("catalog sources fill the catalog once per cwd and one failing source does not block others", () => {
	closeUsage();
	const db = openUsage({ enabled: true, path: ":memory:" });
	assert.ok(db);
	registerCatalogSource(() => {
		throw new Error("boom");
	});
	registerCatalogSource(() => [{ kind: "workflow", name: "review-panel" }]);
	writeCatalog(db, "/p");
	const names = () =>
		(db.db.prepare("SELECT name FROM catalog").all() as { name: string }[]).map((r) => r.name);
	assert.deepEqual(names(), ["review-panel"]);
	closeUsage();
});

test("record takes the session from the ctx it is given and never throws", () => {
	closeUsage();
	const ctx = (id: string) => ({ cwd: "/p", sessionManager: { getSessionId: () => id } });
	record({ kind: "tool", name: "x" }, ctx("a"));
	const db = openUsage({ enabled: true, path: ":memory:" });
	assert.ok(db);
	record({ kind: "tool", name: "x" }, ctx("parent"));
	openUsage({ enabled: true, path: ":memory:" }); // a subagent session starting must not change attribution
	record({ kind: "tool", name: "y" }, ctx("child"));
	record({ kind: "tool", name: "z" }, undefined);
	const rows = db.db.prepare("SELECT session_id s, name n FROM events ORDER BY id").all();
	assert.deepEqual(
		rows.map((r) => `${r.s}:${r.n}`),
		["parent:x", "child:y"],
	);
	closeUsage();
	record({ kind: "tool", name: "x" }, ctx("a"));
});

test("a failed bash call logs only its exit code; other tools log their first message line", () => {
	const res = (text: string) => ({ content: [{ type: "text", text }] });
	assert.deepEqual(failureDetail("bash", res("secret output\n\nCommand exited with code 2")), {
		exit: 2,
	});
	assert.deepEqual(failureDetail("bash", res("Command timed out")), {});
	assert.deepEqual(failureDetail("edit", res("Could not find the text\nmore")), {
		error: "Could not find the text",
	});
});
