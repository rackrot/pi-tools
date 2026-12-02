import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, posix } from "node:path";
import { test } from "node:test";
import { configIssues, defaultMismatches } from "@rackrot/pi-core/config-schema";
import { parseNote } from "@rackrot/pi-core/frontmatter";
import { parse } from "yaml";
import { applyProposal, type IngestContext } from "../src/apply.ts";
import { loadConfig } from "../src/config.ts";
import { wikiSchema } from "../src/config-schema.ts";
import { initWiki } from "../src/init.ts";
import { enqueue, openWiki, readState, type Wiki } from "../src/wiki.ts";

const git = (cwd: string, ...a: string[]) =>
	execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8" });

function vault() {
	const root = mkdtempSync(join(tmpdir(), "wiki-"));
	git(root, "init", "-q", "-b", "main");
	git(root, "config", "user.email", "t@t");
	git(root, "config", "user.name", "t");
	mkdirSync(join(root, "Agent"));
	const w: Wiki = openWiki({
		enabled: true,
		root,
		agentDir: "Agent",
		name: "Wiki",
		maxPagesPerIngest: 2,
	});
	return { root, w };
}

const ctx = (id = "sess-1", extra: Partial<IngestContext> = {}): IngestContext => ({
	sessionId: id,
	entryCount: 10,
	model: "anthropic/claude-test",
	now: new Date("2026-03-05T10:00:00Z"),
	...extra,
});

const page = (path: string, extra: Record<string, unknown> = {}) => ({
	path,
	type: path.split("/")[0] === "sources" ? "source" : "topic",
	title: "Caching",
	description: "How caching works.",
	tags: ["caching"],
	confidence: "medium",
	sources: [{ id: "s1", resource: "session:sess-1#0-4", title: "Session" }],
	body: "# Caching\n\nWe cache reads.[^s1]\n",
	...extra,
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

test("rejected proposals leave the wiki untouched", async () => {
	const { root, w } = vault();
	await initWiki(w);
	const before = snapshot(root);
	const bad: [string, unknown, RegExp][] = [
		["footnote without source", page("topics/a.md", { sources: [] }), /footnote \[\^s1\]/],
		[
			"unknown session",
			page("topics/a.md", { sources: [{ id: "s1", resource: "session:other#0-1" }] }),
			/unknown session/,
		],
		[
			"entries out of range",
			page("topics/a.md", { sources: [{ id: "s1", resource: "session:sess-1#0-99" }] }),
			/outside/,
		],
		["secret", page("topics/a.md", { body: "key AKIAABCDEFGHIJKLMNOP[^s1]" }), /secret/],
		["outside root", page("../Agent/Global/a.md"), /path must be/],
		["into Agent", page("Agent/a.md"), /path must be/],
		["reserved name", page("topics/index.md", { body: "x" }), /path must be/],
		["root index", page("index.md"), /path must be/],
		["dead link", page("topics/a.md", { body: "See [x](b.md).[^s1]" }), /does not resolve/],
		["wikilink", page("topics/a.md", { body: "See [[b]].[^s1]" }), /wikilink/],
		["bad tag", page("topics/a.md", { tags: ["Not Kebab"] }), /kebab/],
		["too long", page("topics/a.md", { body: `${"line\n".repeat(900)}[^s1]` }), /over 800/],
	];
	for (const [name, p, re] of bad) {
		const r = await applyProposal(w, { pages: [p] }, ctx());
		assert.equal(r.status, "rejected", name);
		assert.match((r as { reasons: string[] }).reasons.join("\n"), re, name);
	}
	const many = await applyProposal(
		w,
		{ pages: ["a", "b", "c"].map((n) => page(`topics/${n}.md`)) },
		ctx(),
	);
	assert.equal(many.status, "needs-review");
	assert.deepEqual(snapshot(root), before);
});

test("same session twice is a no-op; a crash before state is resumed without duplicates", async () => {
	const { root, w } = vault();
	await initWiki(w);
	const proposal = {
		pages: [
			page("sources/sess-1.md"),
			page("topics/caching.md", { body: "See [session](../sources/sess-1.md).[^s1]" }),
		],
	};
	await assert.rejects(
		applyProposal(
			w,
			proposal,
			ctx("sess-1", {
				afterPages: () => {
					throw new Error("crash");
				},
			}),
		),
	);
	assert.equal(readState(w).processed["sess-1"], undefined);
	const r = await applyProposal(
		w,
		proposal,
		ctx("sess-1", { now: new Date("2026-03-06T00:00:00Z") }),
	);
	assert.equal(r.status, "applied");
	const log = readFileSync(join(w.dir, "log.md"), "utf8");
	assert.equal(log.match(/\*\*Creation\*\*/g)?.length, 2);
	assert.match(log, /## 2026-03-05/); // the resumed run keeps the first attempt's time
	assert.equal(readdirSync(join(w.dir, "topics")).length, 2); // topics/index.md + caching.md
	const after = snapshot(root);
	assert.equal((await applyProposal(w, proposal, ctx())).status, "noop");
	assert.deepEqual(snapshot(root), after);
	assert.equal(git(root, "status", "--porcelain", "--", "Wiki").trim(), "");
});

/** OKF 0.3 checks over a bundle: ~30 lines, enough for what pi-wiki generates. */
function validate(dir: string) {
	const files = Object.keys(snapshot(dir)).filter((p) => p.endsWith(".md") && !p.startsWith("."));
	const concepts = files.filter((p) => !/(^|\/)(index|log)\.md$/.test(p));
	const root = parseNote(readFileSync(join(dir, "index.md"), "utf8"));
	assert.equal(root.fm.okf_version, "0.3");
	for (const c of concepts) {
		const { fm, body } = parseNote(readFileSync(join(dir, c), "utf8"));
		assert.ok(typeof fm.type === "string" && fm.type, `${c} has type`);
		assert.match(c, /^[a-z-]+\/[a-z0-9-]+\.md$/);
		assert.ok(root.body.includes(`](${c})`), `${c} is in the root index`);
		const ids = new Set((fm.sources as { id: string }[] | undefined)?.map((s) => s.id));
		for (const m of body.matchAll(/\[\^([^\]]+)\]/g))
			assert.ok(ids.has(m[1]), `${c} cites ${m[1]}`);
	}
	for (const f of files) {
		const { fm, body } = parseNote(readFileSync(join(dir, f), "utf8"));
		if (f !== "index.md" && !concepts.includes(f))
			assert.deepEqual(fm, {}, `${f} has no frontmatter`);
		for (const m of body.matchAll(/\]\(([^)]+)\)/g))
			if (!/^https?:/.test(m[1]))
				assert.ok(existsSync(join(dir, posix.dirname(f), m[1])), `${f} -> ${m[1]}`);
	}
	const dates = [...readFileSync(join(dir, "log.md"), "utf8").matchAll(/^## (.+)$/gm)].map(
		(m) => m[1],
	);
	assert.ok(dates.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)));
	assert.deepEqual(dates, [...dates].sort().reverse());
}

test("generated wiki is OKF-conformant and an update keeps a human verified entry byte for byte", async () => {
	const { w } = vault();
	await initWiki(w);
	const first = {
		pages: [
			page("sources/sess-1.md"),
			page("topics/caching.md", { body: "See [session](../sources/sess-1.md).[^s1]" }),
		],
	};
	assert.equal((await applyProposal(w, first, ctx())).status, "applied");
	validate(w.dir);

	const path = join(w.dir, "topics/caching.md");
	const verified =
		'verified: [{ by: "human:ann", at: "2026-03-05T12:00:00Z" }]\nx-acme-owner:   spaced  value';
	const text = readFileSync(path, "utf8").replace("\n---\n", `\n${verified}\n---\n`);
	writeFileSync(path, text);
	const second = {
		pages: [
			page("topics/caching.md", {
				body: "Rewritten.[^s2]",
				sources: [{ id: "s2", resource: "session:sess-2#0-1" }],
			}),
		],
	};
	const r = await applyProposal(
		w,
		second,
		ctx("sess-2", { knownSessions: { "sess-2": 5 }, now: new Date("2026-03-07T00:00:00Z") }),
	);
	assert.equal(r.status, "applied");
	const now = readFileSync(path, "utf8");
	assert.ok(now.includes(verified), "verified and unknown keys kept as written");
	assert.match(now, /Rewritten/);
	const fm = parseNote(now).fm;
	assert.deepEqual(
		(fm.sources as { id: string }[]).map((s) => s.id),
		["s1", "s2"],
	);
	assert.ok(fm.generated && (fm.generated as { at: string }).at > "2026-03-05T12:00:00Z"); // trust drops via generated.at
	validate(w.dir);
});

test("Wiki.base parses with the Bases top-level keys and is never overwritten", async () => {
	const { w } = vault();
	await initWiki(w);
	const path = join(w.dir, "Wiki.base");
	const base = parse(readFileSync(path, "utf8"));
	for (const k of ["filters", "formulas", "properties", "views"]) assert.ok(k in base, k);
	assert.equal(base.filters.and[0], 'file.inFolder("Wiki")');
	assert.deepEqual(
		base.views.map((v: { name: string }) => v.name),
		["Needs review", "Unverified", "Drafts and deprecated", "By type", "Recently updated"],
	);
	writeFileSync(path, "# mine\n");
	await initWiki(w);
	assert.equal(readFileSync(path, "utf8"), "# mine\n");
});

test("queue ignores ingested sessions and duplicates", async () => {
	const { w } = vault();
	enqueue(w, { id: "a", cwd: "/x", at: "t" });
	enqueue(w, { id: "a", cwd: "/x", at: "t" });
	assert.equal(JSON.parse(readFileSync(join(w.dir, ".pi-wiki/queue.json"), "utf8")).length, 1);
});

test("a corrupt state file raises instead of resetting, which would ingest every session again", () => {
	const { w } = vault();
	mkdirSync(join(w.dir, ".pi-wiki"), { recursive: true });
	writeFileSync(join(w.dir, ".pi-wiki", "state.json"), '{"version":1,"processed":[]}');
	assert.throws(() => readState(w), /state\.json/);
});

const schema = JSON.parse(
	readFileSync(new URL("../../core/schema/rackrot-config.schema.json", import.meta.url), "utf8"),
);

test("the wiki schema matches the parser: defaults, a real block and a bad folder name", () => {
	const dir = mkdtempSync(join(tmpdir(), "wiki-schema-"));
	assert.deepEqual(defaultMismatches(schema.properties.wiki, loadConfig(dir, dir)), []);
	const block = wikiSchema.wiki;
	assert.deepEqual(
		configIssues(block, { enabled: true, model: "anthropic/x", schedule: "weekly" }, "global"),
		[],
	);
	assert.ok(configIssues(block, { name: "a/b" }, "global").length);
	assert.ok(configIssues(block, { name: ".hidden" }, "global").length);
});
