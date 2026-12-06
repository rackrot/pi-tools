import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	statSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix } from "node:path";
import { test } from "node:test";
import { writeAtomic } from "@rackrot/pi-core/atomic";
import { configIssues, defaultLeaves, defaultMismatches } from "@rackrot/pi-core/config-schema";
import type { Decider } from "@rackrot/pi-core/decision";
import { findSecret, hashText, parseNote, serializeNote } from "@rackrot/pi-core/frontmatter";
import { walkMarkdown } from "@rackrot/pi-core/fs";
import { captureNotes } from "../src/capture.ts";
import { loadConfig } from "../src/config.ts";
import { memorySchema } from "../src/config-schema.ts";
import {
	applyPromote,
	applyTags,
	applyTierMove,
	applyTopicMerge,
	approveDeleteBatch,
	consolidateDue,
	isFullRun,
	readVaultState,
	runConsolidate,
	writeVaultState,
} from "../src/consolidate.ts";
import { checkWrite, filterRelevant } from "../src/decide.ts";
import { digestSession } from "../src/digest.ts";
import { GitSync } from "../src/git.ts";
import { buildInjection, injectionFor, resetInjection } from "../src/inject.ts";
import { migrateLayout } from "../src/migrate.ts";
import { handoffState, importance, normalizeTags, supersededBy } from "../src/note.ts";
import { INDEX_END, INDEX_START } from "../src/overview.ts";
import { pendingReview, runReview } from "../src/review.ts";
import { summarizeProject } from "../src/summary.ts";
import {
	archiveNote,
	createMemory,
	memoryArchive,
	memoryRead,
	memorySearch,
	memoryWrite,
	noteTarget,
	type WriteParams,
} from "../src/tools.ts";
import { readUses } from "../src/usage.ts";
import { type ConfiguredConfig, nextSteps, projectRel, setupVault } from "../src/vault.ts";

const sh = (cwd: string, ...args: string[]) =>
	execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8" });
const tmp = () => mkdtempSync(join(tmpdir(), "pi-memory-"));

function repo(dir: string, remote?: string) {
	mkdirSync(dir, { recursive: true });
	sh(dir, "init", "-q", "-b", "main");
	sh(dir, "config", "user.email", "t@example.com");
	sh(dir, "config", "user.name", "t");
	if (remote) sh(dir, "remote", "add", "origin", remote);
}

/** A vault in a fresh git repo with the embedder switched off, configured through real config files. */
async function setup() {
	const base = tmp();
	const root = join(base, "vault");
	const agentDir = join(base, "agent");
	repo(root);
	writeFileSync(join(root, "human.md"), "# mine\n");
	sh(root, "add", "human.md");
	sh(root, "commit", "-qm", "init");
	mkdirSync(join(agentDir, "rackrot"), { recursive: true });
	writeFileSync(
		join(agentDir, "rackrot", "config.json"),
		JSON.stringify({ memory: { root, embedding: { provider: "none" } } }),
	);
	const cfg = loadConfig(base, agentDir) as ConfiguredConfig;
	const notes: string[] = [];
	const m = await createMemory(cfg, base, { agentDir, notify: (msg) => notes.push(msg) });
	return { m, root, notes, base };
}

const note = (over: Partial<WriteParams> = {}): WriteParams => ({
	title: "Deploy uses blue green",
	type: "decision",
	body: "We deploy with a blue green switch behind the load balancer.",
	scope: "global",
	...over,
});

test("write indexes the note and commits only the paths it wrote", async () => {
	const { m, root } = await setup();
	writeFileSync(join(root, "human.md"), "# mine, edited in Obsidian\n");
	writeFileSync(join(root, "draft.md"), "untracked human file\n");

	memoryWrite(m, note());
	assert.match(
		await memorySearch(m, { query: "blue green deploy", scope: "global" }),
		/Agent\/Global\/Deploy uses blue green\.md/,
	);

	await m.sync.commit();
	// The search was logged as a use: that file is committed on its own, after the note.
	assert.equal(
		sh(root, "show", "--format=%s", "--name-only", "HEAD").split("\n")[2],
		"Agent/.usage/" + readdirSync(join(root, "Agent", ".usage"))[0],
	);
	assert.equal(
		sh(root, "show", "--name-only", "--format=%s", "HEAD~1").trim(),
		"memory(global): add Deploy uses blue green\n\nAgent/Global/Deploy uses blue green.md\nAgent/Global/index.md\nAgent/index.md",
	);
	const status = sh(root, "status", "--porcelain");
	assert.match(status, /M human\.md/);
	assert.match(status, /\?\? draft\.md/);
});

test("a user-scope note lands in User/ and is only found by user scope", async () => {
	const { m, root } = await setup();
	memoryWrite(m, note({ title: "Prefers tabs", scope: "user", body: "The user prefers tabs." }));
	assert.ok(existsSync(join(root, "Agent", "User", "Prefers tabs.md")));
	const q = { query: "prefers tabs" };
	assert.match(await memorySearch(m, { ...q, scope: "user" }), /Agent\/User\/Prefers tabs\.md/);
	assert.match(await memorySearch(m, { ...q, scope: "project" }), /No notes match/);
	assert.match(await memorySearch(m, { ...q, scope: "global" }), /No notes match/);
});

test("migration sorts loose agent notes into tiers, flags uncertain ones, and runs once", async () => {
	const { m, root } = await setup();
	mkdirSync(join(root, "Agent", "Sub"), { recursive: true });
	writeFileSync(join(root, "Agent", "Likes tabs.md"), "---\ntype: fact\n---\nUser prefers tabs.\n");
	writeFileSync(
		join(root, "Agent", "Sub", "Uses make.md"),
		"---\ntype: fact\n---\nBuild with make.\n",
	);
	writeFileSync(join(root, "Agent", "Odd.md"), "---\ntype: fact\n---\nSomething odd.\n");
	const odds: Record<string, number> = { "Likes tabs": 0.95, "Uses make": 0.02, Odd: 0.5 };
	m.decider = { ask: async (s: { note: { title: string } }) => ({ user: odds[s.note.title] }) };

	await migrateLayout(m);
	assert.ok(existsSync(join(root, "Agent", "User", "Likes tabs.md")));
	assert.ok(existsSync(join(root, "Agent", "Global", "Sub", "Uses make.md")));
	assert.ok(existsSync(join(root, "Agent", "Global", "Odd.md")));
	const review = readFileSync(
		join(root, "Agent", "Global", "Inbox", `Migration ${new Date().toISOString().slice(0, 10)}.md`),
		"utf8",
	);
	assert.match(review, /re-tier\? \[Odd\]\(/);
	assert.ok(!review.includes("Uses make") && !review.includes("Likes tabs"));
	assert.equal(
		sh(root, "log", "-2", "--format=%s"),
		"migrate memory layout v3\nmigrate memory layout v2\n",
	);

	const head = sh(root, "rev-parse", "HEAD");
	await migrateLayout(m);
	assert.equal(sh(root, "rev-parse", "HEAD"), head);
});

test("migration without a decision model puts every loose note in Global and flags it", async () => {
	const { m, root } = await setup();
	mkdirSync(join(root, "Agent"), { recursive: true });
	writeFileSync(join(root, "Agent", "Likes tabs.md"), "---\ntype: fact\n---\nUser prefers tabs.\n");
	await migrateLayout(m);
	assert.ok(existsSync(join(root, "Agent", "Global", "Likes tabs.md")));
	assert.match(
		readFileSync(
			join(
				root,
				"Agent",
				"Global",
				"Inbox",
				`Migration ${new Date().toISOString().slice(0, 10)}.md`,
			),
			"utf8",
		),
		/re-tier\? \[Likes tabs\]\(/,
	);
});

test("a write with invalid frontmatter is refused, but a note's old problems do not block its updates", async () => {
	const { m, root } = await setup();
	assert.throws(() => memoryWrite(m, note({ importance: 9 })), /importance/);
	assert.equal(existsSync(join(root, "Agent", "Global", "Deploy uses blue green.md")), false);
	memoryWrite(m, note());
	const file = join(root, "Agent", "Global", "Deploy uses blue green.md");
	writeFileSync(
		file,
		readFileSync(file, "utf8").replace("type: decision", "type: decision\nstatus: superseded"),
	);
	memoryRead(m, "Agent/Global/Deploy uses blue green.md");
	memoryWrite(m, note({ body: "Updated although the old status is outside the OKF vocabulary." }));
	assert.match(readFileSync(file, "utf8"), /Updated although/);
});

test("a corrupt vault state is not overwritten, so deleteConfirmed cannot be silently reset", async () => {
	const { m, root } = await setup();
	writeVaultState(m, { deleteConfirmed: true }, "test");
	const file = join(root, "Agent", ".consolidate", "state.json");
	writeFileSync(file, '{"deleteConfirmed": "yes"');
	assert.deepEqual(readVaultState(m), {});
	assert.throws(() => writeVaultState(m, { lastRun: "2026-01-01" }, "test"), /state\.json/);
	assert.match(readFileSync(file, "utf8"), /deleteConfirmed/);
});

test("importance and tags are stored normalised, kept on update, and counted by the index", async () => {
	const { m, root } = await setup();
	const file = join(root, "Agent", "Global", "Deploy uses blue green.md");
	memoryWrite(
		m,
		note({ importance: 4, tags: ["Deploy Ops", "deploy-ops", "CI", "a", "b", "c", "d"] }),
	);
	const fm = parseNote(readFileSync(file, "utf8")).fm;
	assert.equal(fm.importance, 4);
	assert.deepEqual(fm.tags, ["deploy-ops", "ci", "a", "b", "c"]);
	memoryRead(m, "Agent/Global/Deploy uses blue green.md");
	memoryWrite(m, note({ body: "Changed body, same metadata." }));
	assert.deepEqual(parseNote(readFileSync(file, "utf8")).fm.tags, [
		"deploy-ops",
		"ci",
		"a",
		"b",
		"c",
	]);
	assert.deepEqual(m.index.tagCounts()[0], ["a", 1]);
	assert.equal(importance({ importance: "high" }), 3);
});

test("aliases keep c++ and c# apart, and extra_tags and lifecycle are stored, kept on update and searchable", async () => {
	const { m, root } = await setup();
	assert.deepEqual(normalizeTags(["C++", "C#", "Postgres", "node.js"]), [
		"cpp",
		"csharp",
		"postgresql",
		"nodejs",
	]);
	const file = join(root, "Agent", "Global", "Deploy uses blue green.md");
	memoryWrite(
		m,
		note({ tags: ["deploy"], extra_tags: ["Zero Downtime", "deploy"], lifecycle: "deprecated" }),
	);
	const fm = parseNote(readFileSync(file, "utf8")).fm;
	assert.deepEqual(fm.extra_tags, ["zero-downtime"]);
	assert.equal(fm.lifecycle, "deprecated");
	memoryRead(m, "Agent/Global/Deploy uses blue green.md");
	memoryWrite(m, note({ body: "Changed body, same metadata." }));
	assert.deepEqual(parseNote(readFileSync(file, "utf8")).fm.extra_tags, ["zero-downtime"]);
	m.index.sync();
	assert.equal(m.index.bm25("zero", () => true, 5).length, 1);
	assert.deepEqual(m.index.tagCounts(), [["deploy", 1]]);
});

test("capture of a user-tier note is staged in User/Inbox even in auto mode", async () => {
	const { m, root } = await setup();
	const entries = [{ id: "1", type: "message", message: { role: "user", content: "I like tabs" } }];
	const reply = JSON.stringify({
		notes: [
			{
				title: "Likes tabs",
				type: "rule",
				body: "Use tabs.",
				tier: "user",
				importance: 5,
				tags: ["Style"],
			},
		],
	});
	await captureNotes(m, async () => reply, entries);
	const text = readFileSync(join(root, "Agent", "User", "Inbox", "Likes tabs.md"), "utf8");
	assert.match(text, /importance: 5/);
	assert.match(text, /- style/);
});

test("reads, shown search hits and cited notes are logged per host; injection and human notes are not", async () => {
	const { m, root } = await setup();
	memoryWrite(m, note({ pin: true }));
	memoryWrite(m, note({ title: "Other fact", type: "fact", body: "Unrelated zebra facts." }));
	const rel = "Agent/Global/Deploy uses blue green.md";
	buildInjection(m);
	memoryRead(m, rel);
	memoryRead(m, "human.md");
	await memorySearch(m, { query: "zebra", scope: "all" });
	const entries = [{ id: "1", type: "message", message: { role: "user", content: "deploy it" } }];
	const reply = JSON.stringify({ notes: [], used: [rel, "Agent/Invented.md"] });
	await captureNotes(m, async () => reply, entries);

	const file = readdirSync(join(root, "Agent", ".usage"))[0];
	const lines = readFileSync(join(root, "Agent", ".usage", file), "utf8")
		.trim()
		.split("\n")
		.map((l) => JSON.parse(l));
	assert.deepEqual(
		lines.map((l) => [l.kind, l.path]),
		[
			["read", rel],
			["search", "Agent/Global/Other fact.md"],
			["cited", rel],
		],
	);
	writeFileSync(
		join(root, "Agent", ".usage", "other.jsonl"),
		`${JSON.stringify({ ...lines[0], kind: "search" })}\nnot json\n`,
	);
	assert.equal(readUses(m).length, 4);
});

test("user notes are injected by effective importance: used ones stay, unused ones decay, 5 has a floor", async () => {
	const { m, root } = await setup();
	const day = 86_400_000;
	const ago = (d: number) => new Date(Date.now() - d * day);
	const user = join(root, "Agent", "User");
	mkdirSync(user, { recursive: true });
	const put = (name: string, importance: number, daysOld: number) => {
		const file = join(user, `${name}.md`);
		writeFileSync(
			file,
			serializeNote(
				{
					type: "rule",
					importance,
					created: ago(daysOld).toISOString(),
					updated: ago(daysOld).toISOString(),
				},
				`${name} body`,
			),
		);
		utimesSync(file, ago(daysOld), ago(daysOld));
	};
	put("Fresh use", 4, 100);
	put("Stale", 4, 40);
	put("Old five", 5, 200);
	const use = (name: string, d: number) =>
		JSON.stringify({
			ts: ago(d).toISOString(),
			path: `Agent/User/${name}.md`,
			project: "p",
			session: "s",
			kind: "read",
		});
	mkdirSync(join(root, "Agent", ".usage"), { recursive: true });
	writeFileSync(
		join(root, "Agent", ".usage", "x.jsonl"),
		`${use("Fresh use", 1)}\n${use("Old five", 200)}\n`,
	);

	const out = buildInjection(m);
	assert.ok(out.includes("## User: Fresh use"));
	assert.ok(out.includes("## User: Old five"));
	assert.ok(!out.includes("Stale body"));
});

test("stale-write guard and vault boundaries", async () => {
	const { m, root } = await setup();
	memoryWrite(m, note());
	const file = join(root, "Agent", "Global", "Deploy uses blue green.md");

	memoryWrite(m, note({ body: "Updated after our own write." }));
	writeFileSync(file, `${readFileSync(file, "utf8")}\nhuman addition\n`);
	assert.throws(() => memoryWrite(m, note({ body: "overwrite" })), /changed on disk/);
	memoryRead(m, "Agent/Global/Deploy uses blue green.md");
	memoryWrite(m, note({ body: "merged with the human addition" }));

	m.hashes.clear();
	assert.throws(() => memoryWrite(m, note()), /not read in this session/);

	assert.throws(() => memoryRead(m, "../outside.md"), /outside the vault/);
	assert.throws(() => memoryRead(m, ".git/config"), /off limits/);
	// A title cannot climb out of the agent folder: separators are flattened into the file name.
	memoryWrite(m, note({ title: "../../escape", body: "different words entirely here" }));
	assert.ok(existsSync(join(root, "Agent", "Global", "escape.md")));
	assert.ok(!existsSync(join(root, "..", "escape.md")));
});

test("duplicates and secrets are refused", async () => {
	const { m } = await setup();
	memoryWrite(m, note());
	assert.throws(() => memoryWrite(m, note({ title: "Blue green deploys" })), /near-duplicate/);
	assert.throws(
		() =>
			memoryWrite(
				m,
				note({ title: "Cloud access", type: "fact", body: "key AKIAIOSFODNN7EXAMPLE works" }),
			),
		/secret \(AWS access key\)/,
	);
});

test("pull conflict aborts the rebase and disables sync", async () => {
	const base = tmp();
	const bare = join(base, "remote.git");
	mkdirSync(bare);
	sh(bare, "init", "-q", "--bare", "-b", "main");
	const clone = (name: string) => {
		const dir = join(base, name);
		repo(dir, bare);
		return dir;
	};
	const a = clone("a");
	writeFileSync(join(a, "Note.md"), "base\n");
	sh(a, "add", "Note.md");
	sh(a, "commit", "-qm", "base");
	sh(a, "push", "-q", "-u", "origin", "main");
	const b = clone("b");
	sh(b, "pull", "-q", "origin", "main");
	sh(b, "branch", "-q", "--set-upstream-to=origin/main", "main");

	writeFileSync(join(a, "Note.md"), "from a\n");
	sh(a, "commit", "-qam", "a");
	sh(a, "push", "-q");
	writeFileSync(join(b, "Note.md"), "from b\n");
	sh(b, "commit", "-qam", "b");
	const head = sh(b, "rev-parse", "HEAD");

	const notes: string[] = [];
	const sync = await GitSync.open(b, {
		notify: (m) => notes.push(m),
		commitIntervalMinutes: 0,
		push: true,
	});
	assert.equal(await sync.pull(), false);
	assert.ok(sync.disabled);
	assert.equal(notes.length, 1);
	assert.equal(sh(b, "rev-parse", "HEAD"), head);
	assert.ok(!existsSync(join(b, ".git", "rebase-merge")));
	assert.equal(sh(b, "status", "--porcelain").trim(), "");
	assert.match(await sync.syncNow(), /disabled/);
});

test("project Overview index follows writes and archives, keeps prose, and commit says add/update", async () => {
	const { m, root } = await setup();
	const subject = () => sh(root, "log", "-1", "--format=%s").trim();
	const overview = join(root, "Agent", "Projects", m.project.slug, "Overview.md");
	const p = (over: Partial<WriteParams>) => note({ scope: "project", ...over });

	memoryWrite(m, p({ title: "Use pnpm", body: "Package manager is pnpm." }));
	await m.sync.commit();
	assert.match(subject(), /^memory\(.+\): add Use pnpm$/);
	assert.match(
		readFileSync(overview, "utf8"),
		/### Decisions\n- \[Use pnpm\]\(Decisions\/Use%20pnpm\.md\) — Package manager is pnpm\./,
	);

	// The agent writes prose above the block; the next index rebuild must neither refuse nor drop it.
	const text = memoryRead(m, `Agent/Projects/${m.project.slug}/Overview.md`);
	memoryWrite(
		m,
		p({
			title: "x",
			type: "overview",
			body: `Hand-written summary.\n\n${text.slice(text.indexOf("<!--"))}`,
		}),
	);
	memoryWrite(
		m,
		p({ title: "Release flow", type: "fact", body: "Releases come from release-please." }),
	);
	memoryWrite(m, p({ title: "Use pnpm", body: "Package manager is pnpm 10." }));
	await m.sync.commit();
	let file = readFileSync(overview, "utf8");
	assert.match(file, /Hand-written summary\.\n\n<!-- memory:index:start -->/);
	assert.match(file, /### Other\n- \[Release flow\]\(/);
	assert.match(subject(), /add Release flow; update Use pnpm/);

	memoryArchive(m, `Agent/Projects/${m.project.slug}/Decisions/Use pnpm.md`);
	await m.sync.commit();
	file = readFileSync(overview, "utf8");
	assert.ok(!file.includes("Use pnpm"));
	assert.match(file, /Hand-written summary\./);
	assert.match(subject(), /archive Use pnpm/);
});

/** A project with `n` notes written, so Overview.md exists and counts `n` changes. */
async function projectWith(n: number) {
	const s = await setup();
	for (let i = 0; i < n; i++)
		memoryWrite(
			s.m,
			note({
				scope: "project",
				title: `Fact ${i}`,
				type: "fact",
				body: `Distinct statement number ${i} about ${["deploy pipeline releases", "database schema migrations", "frontend rendering cache"][i]}.`,
			}),
		);
	const rel = `Agent/Projects/${s.m.project.slug}/Overview.md`;
	return { ...s, rel, abs: join(s.root, rel) };
}

test("summary worker rewrites prose only, resets the counter, and rejects unsafe output", async () => {
	const { m, abs, rel } = await projectWith(3);
	const before = readFileSync(abs, "utf8");
	const block = before.slice(
		before.indexOf(INDEX_START),
		before.indexOf(INDEX_END) + INDEX_END.length,
	);
	assert.match(before, /summary-changes: 3/);
	m.sync.dirty.clear();

	for (const bad of ["Key AKIAABCDEFGHIJKLMNOP leaked", `x ${INDEX_START} y`]) {
		assert.match(await summarizeProject(m, async () => bad, { force: true }), /^rejected/);
		assert.equal(readFileSync(abs, "utf8"), before);
	}
	assert.equal(m.sync.dirty.size, 0);

	// Overlong prose is shortened by a second call instead of rejected; still too long is rejected.
	const long = "x".repeat(4000);
	const calls: string[] = [];
	const shortened = await summarizeProject(
		m,
		async (_s, p) => {
			calls.push(p);
			return calls.length === 1 ? long : "# Widget\n\nShort.";
		},
		{ force: true },
	);
	assert.equal(shortened, "summary refreshed");
	assert.match(calls[1], /limit is 3000/);
	assert.match(readFileSync(abs, "utf8"), /Short\./);
	assert.match(await summarizeProject(m, async () => long, { force: true }), /too long/);
	writeFileSync(abs, before);
	m.hashes.delete(rel);
	m.sync.dirty.clear();

	let prompt = "";
	const result = await summarizeProject(m, async (_s, p) => {
		prompt = p;
		return "# Widget\n\nA widget service. See [[Fact 0]].";
	});
	assert.equal(result, "summary refreshed");
	assert.match(prompt, /Distinct statement number 2/);
	const after = readFileSync(abs, "utf8");
	assert.ok(after.includes(block));
	assert.match(
		after,
		/# Widget\n\nA widget service\. See \[\[Fact 0\]\]\.\n\n<!-- memory:index:start -->/,
	);
	assert.match(after, /summary-changes: 0/);
	assert.match(after, /summarized: \d{4}-/);
	assert.match(after, /type: overview/);
	assert.ok(m.sync.dirty.has(rel));
});

test("summary worker skips below minChanges and after a human edit", async () => {
	const never = async () => {
		throw new Error("model must not be called");
	};
	const few = await projectWith(2);
	assert.match(await summarizeProject(few.m, never), /^skipped: 2 change/);

	const edited = await projectWith(3);
	writeFileSync(edited.abs, `${readFileSync(edited.abs, "utf8")}\nHuman addition\n`);
	assert.match(await summarizeProject(edited.m, never), /^skipped: .*edited/);
	assert.match(readFileSync(edited.abs, "utf8"), /Human addition/);
});

test("init commits only its own files, leaves user notes untracked, and is idempotent", async () => {
	const root = join(tmp(), "Vault");
	mkdirSync(join(root, ".obsidian"), { recursive: true });
	writeFileSync(join(root, "human.md"), "# mine\n");
	writeFileSync(join(root, ".obsidian", "app.json"), "{}");
	const cfg = { root, agentDir: "Agent", projects: "Projects" } as ConfiguredConfig;
	const env = { GIT_CONFIG_GLOBAL: join(tmp(), "gitconfig") };
	Object.assign(process.env, env);
	execFileSync("git", ["config", "-f", env.GIT_CONFIG_GLOBAL, "user.name", "t"]);
	execFileSync("git", ["config", "-f", env.GIT_CONFIG_GLOBAL, "user.email", "t@example.com"]);

	const first = await setupVault(cfg, { init: true });
	assert.ok(first.done.includes("git init"));
	assert.ok(existsSync(join(root, "Agent", "Projects")));
	assert.match(readFileSync(join(root, ".gitignore"), "utf8"), /\.trash\//);
	assert.equal(sh(root, "log", "--format=%s").trim(), "memory: initialize agent folder");
	assert.deepEqual(sh(root, "ls-files").trim().split("\n").sort(), [
		".gitattributes",
		".gitignore",
	]);
	assert.match(sh(root, "status", "--porcelain"), /\?\? human\.md/);
	assert.match((await nextSteps(cfg)).join("\n"), /remote add origin/);

	await setupVault(cfg, { init: true });
	assert.equal(sh(root, "rev-list", "--count", "HEAD").trim(), "1");
	sh(root, "remote", "add", "origin", join(tmp(), "none.git"));
	assert.match((await nextSteps(cfg)).join("\n"), /push -u origin main/);
});

test("a project config cannot move the agent folder; `.` is not a folder", () => {
	const base = tmp();
	const agentDir = join(base, "agent");
	mkdirSync(join(agentDir, "rackrot"), { recursive: true });
	mkdirSync(join(base, ".pi"));
	const global = (memory: object) =>
		writeFileSync(join(agentDir, "rackrot", "config.json"), JSON.stringify({ memory }));
	writeFileSync(
		join(base, ".pi", "rackrot.json"),
		JSON.stringify({ memory: { agentDir: "Personal", projects: "Journal", push: "never" } }),
	);
	global({ root: join(base, "vault"), agentDir: "Bot" });
	const cfg = loadConfig(base, agentDir);
	assert.deepEqual([cfg.agentDir, cfg.projects, cfg.push], ["Bot", "Projects", "never"]);
	global({ root: join(base, "vault"), agentDir: "." });
	assert.equal(loadConfig(base, agentDir).agentDir, "Agent");
});

test("notes a session wrote but never committed are committed by the next session", async () => {
	const { m, root } = await setup();
	memoryWrite(m, note());
	// The first session dies here: no commit, no finalize.
	const next = await GitSync.open(root, {
		notify: () => {},
		commitIntervalMinutes: 0,
		push: false,
	});
	await next.start();
	assert.equal(
		sh(root, "log", "-1", "--format=%s").trim(),
		"memory(global): add Deploy uses blue green",
	);
	await m.sync.commit();
	assert.equal(sh(root, "rev-list", "--count", "HEAD").trim(), "2");
});

test("a gitignored archive does not stop the commit of the other notes", async () => {
	const { m, root } = await setup();
	writeFileSync(join(root, ".gitignore"), "Agent/archive/\n");
	sh(root, "add", ".gitignore");
	sh(root, "commit", "-qm", "ignore archive");
	memoryWrite(m, note());
	memoryWrite(m, note({ title: "Prefers tabs", scope: "user", body: "The user prefers tabs." }));
	await m.sync.commit();
	archiveNote(m, "Agent/Global/Deploy uses blue green.md");
	await m.sync.commit();
	assert.equal(m.sync.disabled, undefined);
	assert.equal(sh(root, "status", "--porcelain", "--", "Agent").trim(), "");
});

test("secret check lets env references and prose through", () => {
	for (const body of [
		"Set token: ${FORGEJO_TOKEN} in the config",
		"const token = process.env.API_TOKEN",
		"the secret: use-the-vault-entry-named-x",
	])
		assert.equal(findSecret(body), undefined, body);
	assert.equal(findSecret("password = hunter2hunter2"), "credential assignment");
});

test("a pull that leaves conflict markers in uncommitted edits is reported and stops sync", async () => {
	const base = tmp();
	const bare = join(base, "remote.git");
	mkdirSync(bare);
	sh(bare, "init", "-q", "--bare", "-b", "main");
	const a = join(base, "a");
	repo(a, bare);
	writeFileSync(join(a, "Note.md"), "base\n");
	sh(a, "add", "Note.md");
	sh(a, "commit", "-qm", "base");
	sh(a, "push", "-q", "-u", "origin", "main");
	const b = join(base, "b");
	repo(b, bare);
	sh(b, "pull", "-q", "origin", "main");
	sh(b, "branch", "-q", "--set-upstream-to=origin/main", "main");
	writeFileSync(join(a, "Note.md"), "from a\n");
	sh(a, "commit", "-qam", "a");
	sh(a, "push", "-q");
	writeFileSync(join(b, "Note.md"), "human edit, not committed\n");

	const notes: string[] = [];
	const sync = await GitSync.open(b, {
		notify: (m) => notes.push(m),
		commitIntervalMinutes: 0,
		push: true,
	});
	await sync.pull();
	assert.match(sync.disabled ?? "", /conflict markers: Note\.md/);
	assert.equal(notes.length, 1);
});

test("a superseded note is marked, ranked after current notes, and not injected", async () => {
	const { m } = await setup();
	memoryWrite(m, note({ title: "Deploy old", body: "Deploy with capistrano.", pin: true }));
	memoryWrite(
		m,
		note({
			title: "Deploy new",
			body: "Deploy with capistrano replaced by blue green.",
			supersedes: ["Agent/Global/Deploy old.md"],
		}),
	);
	const out = await memorySearch(m, { query: "deploy capistrano", scope: "global" });
	assert.ok(out.indexOf("Deploy new") < out.indexOf("Deploy old"));
	assert.match(out, /Deploy old.*\[superseded by Deploy new\]/);
	assert.ok(!buildInjection(m).includes("Pinned: Deploy old"));
	assert.throws(
		() => memoryWrite(m, note({ title: "Other", body: "x y z", supersedes: ["Agent/Missing.md"] })),
		/Cannot supersede/,
	);
});

test("decision checks block injection, advise on outdated notes, and fail open", async () => {
	const { m } = await setup();
	m.cfg.decision.threshold = 0.5;
	memoryWrite(m, note({ title: "Deploy old", body: "Deploy with capistrano." }));
	const fake = (over: Record<string, number>): Decider => ({
		ask: async (_s, q) => Object.fromEntries(Object.keys(q).map((k) => [k, over[k] ?? 0])),
	});
	const p = note({ title: "Deploy new", body: "Deploy with capistrano replaced by blue green." });
	const rel = noteTarget(m, p).rel;

	const out = await checkWrite(m, fake({ "outdates:Agent/Global/Deploy old.md": 0.9 }), rel, p);
	assert.match(out.advice.join(), /supersedes: \["Agent\/Global\/Deploy old\.md"\]/);
	assert.equal((await checkWrite(m, fake({ injection: 0.9 }), rel, p)).blocked !== undefined, true);
	// Between the thresholds a write is not blocked: a false positive must not refuse a legitimate rule.
	assert.equal((await checkWrite(m, fake({ injection: 0.6 }), rel, p)).blocked, undefined);

	const down: Decider = {
		ask: async () => {
			throw new Error("503");
		},
	};
	const failed = await checkWrite(m, down, rel, p);
	assert.equal(failed.blocked, undefined);
	assert.match(failed.advice.join(), /skipped: 503/);
	const notes = [{ id: 1, path: "Agent/Global/Deploy old.md", title: "Deploy old", body: "x" }];
	assert.deepEqual((await filterRelevant(m, down, "deploy", notes)).notes, notes);
});

test("session digest is written as a log note from prose only, and refused when short or leaking", async () => {
	const { m, root } = await setup();
	const msg = (role: string, text: string) => ({
		type: "message",
		message: { role, content: text },
	});
	const entries = [
		msg("user", "why does upload fail?"),
		msg("assistant", "Timezone bug in fixtures."),
		{ type: "message", message: { role: "toolResult", content: "SECRET-TOOL-OUTPUT" } },
		msg("user", "fix it"),
		msg("user", "and add a test"),
	];
	let prompt = "";
	const call = async (_s: string, p: string) => {
		prompt = p;
		return "- Upload failure was a timezone bug in fixtures.";
	};
	assert.match(
		await digestSession(m, call, { id: "abcdef123456", entries: entries.slice(0, 2) }),
		/too short/,
	);
	assert.equal(
		await digestSession(m, call, { id: "abcdef123456", entries }),
		"session digest written",
	);
	assert.ok(!prompt.includes("SECRET-TOOL-OUTPUT") && prompt.includes("Timezone bug"));
	const files = readdirSync(join(root, "Agent", "Projects", m.project.slug, "Log"));
	assert.match(files[0], /^\d{4}-\d{2}-\d{2} abcdef12\.md$/);

	const leak = await digestSession(m, async () => "key AKIAIOSFODNN7EXAMPLE", {
		id: "zzzzzzzz1111",
		entries,
	});
	assert.match(leak, /^rejected/);
});

test("the injected section stays identical across writes until reset, so the prompt hash is stable", async () => {
	const { m } = await setup();
	memoryWrite(m, note({ title: "Pinned one", body: "First fact.", pin: true }));
	const first = injectionFor(m);
	memoryWrite(m, note({ title: "Pinned two", body: "Second fact, different.", pin: true }));
	assert.equal(injectionFor(m), first);
	resetInjection(m);
	assert.match(injectionFor(m), /Pinned two/);
});

test("capture writes proposed notes through the write guards, supersedes, stages on request, and resumes after its cursor", async () => {
	const { m, root } = await setup();
	const msg = (id: string, role: string, text: string) => ({
		id,
		type: "message",
		message: { role, content: text },
	});
	const entries = [msg("1", "user", "use pnpm not npm"), msg("2", "assistant", "ok")];
	const project = `Agent/Projects/${m.project.slug}`;
	memoryWrite(m, note({ title: "Use npm", scope: "project", body: "Package manager is npm." }));
	const reply = JSON.stringify({
		notes: [
			{
				title: "Use pnpm",
				type: "decision",
				body: "pnpm replaces npm: faster installs.",
				supersedes: `${project}/Decisions/Use npm.md`,
			},
			{ title: "Leaky", type: "fact", body: "key AKIAIOSFODNN7EXAMPLE" },
			{ title: "Bad kind", type: "status", body: "doing x" },
		],
	});
	let prompt = "";
	const call = async (_s: string, p: string) => {
		prompt = p;
		return `Here you go:\n${reply}`;
	};

	assert.match(await captureNotes(m, call, entries), /captured 1 note\(s\): Use pnpm/);
	assert.ok(prompt.includes("Use npm"));
	assert.match(readFileSync(join(root, project, "Decisions", "Use npm.md"), "utf8"), /superseded/);
	assert.match(
		readFileSync(join(root, project, "Decisions", "Use pnpm.md"), "utf8"),
		/source: session/,
	);

	// Nothing new since the cursor: no model call at all.
	assert.equal(await captureNotes(m, call, entries), "no capture: nothing new");

	m.cfg.capture.mode = "stage";
	const more = [...entries, msg("3", "user", "and never use yarn")];
	const staged = JSON.stringify({
		notes: [{ title: "No yarn", type: "rule", body: "Never use yarn." }],
	});
	assert.match(await captureNotes(m, async () => staged, more), /to Inbox\/: No yarn/);
	assert.ok(existsSync(join(root, project, "Inbox", "No yarn.md")));
});

test("two sessions on one vault: both commit their own notes, the index lists both, duplicates are seen across sessions", async () => {
	const { m: a, root, base } = await setup();
	const agentDir = join(base, "agent");
	const b = await createMemory(a.cfg, base, { agentDir, notify: () => {} });
	const p = (over: Partial<WriteParams>) => note({ scope: "project", ...over });

	memoryWrite(
		a,
		p({ title: "Alpha", type: "fact", body: "Alpha is deployed with a blue green switch." }),
	);
	memoryWrite(b, p({ title: "Beta", type: "fact", body: "Beta uses SQS for its job queue." }));
	// b never searched, yet its duplicate check must see a's note.
	assert.throws(
		() =>
			memoryWrite(
				b,
				p({
					title: "Alpha again",
					type: "fact",
					body: "Alpha is deployed with a blue green switch.",
				}),
			),
		/near-duplicate/,
	);

	await Promise.all([a.sync.commit(), b.sync.commit()]);
	assert.equal(a.sync.disabled, undefined);
	assert.equal(b.sync.disabled, undefined);
	assert.equal(sh(root, "status", "--porcelain", "--", "Agent").trim(), "");
	const committed = sh(root, "log", "--name-only", "--format=").split("\n");
	assert.ok(
		committed.some((f) => f.endsWith("Alpha.md")) && committed.some((f) => f.endsWith("Beta.md")),
	);
	const overview = readFileSync(
		join(root, "Agent", "Projects", a.project.slug, "Overview.md"),
		"utf8",
	);
	assert.match(overview, /\[Alpha\]\(/);
	assert.match(overview, /\[Beta\]\(/);
});

test("writeAtomic refuses to create over an existing note or update one that changed", () => {
	const file = join(tmp(), "n.md");
	writeAtomic(file, "one", null);
	assert.throws(() => writeAtomic(file, "two", null), /^Error: exists/);
	assert.throws(() => writeAtomic(file, "two", hashText("not the content")), /^Error: changed/);
	writeAtomic(file, "two", hashText("one"));
	assert.equal(readFileSync(file, "utf8"), "two");
});

// consolidate: notes are written straight to disk (memory_write refuses near-duplicates, which is
// what these tests need) and backdated, because the job leaves anything touched in the last 24h alone.
type Mem = Awaited<ReturnType<typeof setup>>["m"];
const project = (m: Mem) => join(m.cfg.root, "Agent", "Projects", m.project.slug);
function seed(m: Mem, title: string, body: string, days: number, fm: Record<string, unknown> = {}) {
	const file = join(project(m), `${title}.md`);
	mkdirSync(project(m), { recursive: true });
	const at = new Date(Date.now() - days * 86_400_000);
	writeFileSync(
		file,
		serializeNote(
			{
				type: "fact",
				created: at.toISOString(),
				updated: at.toISOString(),
				source: "agent",
				...fm,
			},
			body,
		),
	);
	utimesSync(file, at, at);
}
const changeLog = (m: Mem) =>
	readdirSync(join(project(m), ".consolidate"))
		.filter((f) => f.startsWith("changes-"))
		.flatMap((f) =>
			readFileSync(join(project(m), ".consolidate", f), "utf8")
				.trim()
				.split("\n")
				.map((l) => JSON.parse(l)),
		);

test("consolidate archives old superseded notes, drops old change logs and commits once", async () => {
	const { m, root } = await setup();
	seed(m, "Old plan", "We ship on Fridays.", 40, {
		status: "superseded",
		superseded_by: "[[New plan]]",
	});
	seed(m, "New plan", "We ship on Tuesdays.", 40);
	mkdirSync(join(project(m), ".consolidate"), { recursive: true });
	const stale = join(project(m), ".consolidate", "changes-2020-01-01.jsonl");
	writeFileSync(stale, "{}\n");

	await runConsolidate(m, [m.project.slug]);

	assert.ok(!existsSync(join(project(m), "Old plan.md")));
	assert.ok(existsSync(join(root, "Agent", "archive", "Projects", m.project.slug, "Old plan.md")));
	assert.ok(existsSync(join(project(m), "New plan.md")));
	assert.ok(!existsSync(stale));
	const entries = changeLog(m);
	assert.ok(entries.some((e) => e.action === "archive" && e.applied && e.before.length === 1));
	assert.ok(!JSON.stringify(entries).includes("Fridays"));
	assert.match(
		sh(root, "log", "-1", "--format=%B"),
		/^consolidate memory\n\n- archive .*Old plan\.md/,
	);
	const files = sh(root, "show", "--name-only", "--format=", "HEAD");
	assert.match(files, /\.consolidate\/changes-/);
	assert.match(files, /archive\/Projects\/.*Old plan\.md/);
	assert.doesNotMatch(sh(root, "status", "--porcelain", "--", "Agent"), /\.consolidate|archive/);
});

test("consolidate applies outdated verdicts above autoThreshold and lists the rest for review", async () => {
	const { m } = await setup();
	const body = "Deploys go through the blue green switch on the load balancer.";
	seed(m, "Deploy A", body, 60);
	seed(m, "Deploy B", body, 59);
	seed(m, "Deploy C", body, 30);
	// Deploy C is newer than A and B, so only they are asked about it: A with 0.95, B with 0.7.
	m.decider = {
		ask: async (state, q) => {
			const name = (state as { note: { title: string } }).note.title;
			const p = name === "Deploy A" ? 0.95 : name === "Deploy B" ? 0.7 : 0;
			return Object.fromEntries(
				Object.keys(q).map((k) => [
					k,
					k.includes(":Agent/Projects/") &&
					k.startsWith("outdated:Agent/Projects/" + m.project.slug + "/Deploy C")
						? p
						: 0,
				]),
			);
		},
	};
	await runConsolidate(m, [m.project.slug]);

	assert.match(readFileSync(join(project(m), "Deploy A.md"), "utf8"), /status: deprecated/);
	assert.doesNotMatch(readFileSync(join(project(m), "Deploy B.md"), "utf8"), /superseded/);
	const review = readdirSync(join(project(m), "Inbox")).find((f) => f.startsWith("Consolidation "));
	assert.ok(review);
	assert.match(readFileSync(join(project(m), "Inbox", review), "utf8"), /\[Deploy B\]\(/);
	const log = changeLog(m);
	assert.ok(log.some((e) => e.action === "supersede" && e.applied));
	assert.ok(log.some((e) => e.action === "queue-review" && !e.applied));
});

test("a second consolidate run exits while the first holds the lease", async () => {
	const { m } = await setup();
	seed(m, "Only note", "Some fact about caching.", 5);
	seed(m, "Other note", "Some fact about queues.", 5);
	let release = () => {};
	const gate = new Promise<void>((r) => (release = r));
	m.decider = { ask: () => gate.then(() => ({ stale: 0 })) };
	const first = runConsolidate(m, [m.project.slug]);
	await new Promise((r) => setTimeout(r, 100));
	assert.match(await runConsolidate(m, [m.project.slug]), /holds the lease/);
	release();
	await first;
	assert.doesNotMatch(await runConsolidate(m, [m.project.slug]), /holds the lease/);
});

test("consolidate merges duplicates into one note and archives both originals", async () => {
	const { m, root } = await setup();
	const body = "The cache entries expire after sixty seconds in the edge tier.";
	seed(m, "Cache TTL one", body, 20);
	seed(m, "Cache TTL two", body, 21);
	m.decider = {
		ask: async (_s, q) =>
			Object.fromEntries(Object.keys(q).map((k) => [k, k.startsWith("duplicate:") ? 0.95 : 0])),
	};
	const call = async () =>
		JSON.stringify({ title: "Cache TTL", body: "Edge cache entries expire after 60 seconds." });
	await runConsolidate(m, [m.project.slug], { call });

	const merged = readFileSync(join(project(m), "Cache TTL.md"), "utf8");
	assert.match(merged, /supersedes:/);
	const archive = join(root, "Agent", "archive", "Projects", m.project.slug);
	assert.deepEqual(readdirSync(archive).sort(), ["Cache TTL one.md", "Cache TTL two.md"]);
	assert.equal(changeLog(m).filter((e) => e.action === "merge" && e.applied).length, 1);

	// A merge that leaks a secret is refused and both originals stay.
	seed(m, "Key one", "The signing service uses the shared key for the build.", 20);
	seed(m, "Key two", "The signing service uses the shared key for the build.", 21);
	const leaky = async () => JSON.stringify({ title: "Keys", body: "token = abcd1234efgh5678ijkl" });
	await runConsolidate(m, [m.project.slug], { call: leaky });
	assert.ok(
		existsSync(join(project(m), "Key one.md")) && existsSync(join(project(m), "Key two.md")),
	);
	assert.ok(!existsSync(join(project(m), "Keys.md")));
});

// Two old notes each outdated by a newer one; the first-pass decider is only 0.7 sure, so both are queued.
async function queued() {
	const { m } = await setup();
	seed(m, "Deploy old", "Deploys go through the blue green switch on the load balancer.", 60);
	seed(m, "Deploy new", "Deploys go through the blue green switch on the load balancer.", 30);
	seed(
		m,
		"Backup old",
		"Nightly backups of the database run at two in the morning to cold storage.",
		60,
	);
	seed(
		m,
		"Backup new",
		"Nightly backups of the database run at two in the morning to cold storage.",
		30,
	);
	m.decider = {
		// only the matching old/new pair, so the verdicts do not depend on neighbour order
		ask: async (s, q) =>
			Object.fromEntries(
				Object.keys(q).map((k) => {
					const topic = /Deploy|Backup/.exec(JSON.stringify(s))?.[0] ?? "";
					return [k, k.startsWith("outdated:") && k.endsWith(`${topic} new.md`) ? 0.7 : 0];
				}),
			),
	};
	await runConsolidate(m, [m.project.slug]);
	m.decider = { ask: async (_s, q) => Object.fromEntries(Object.keys(q).map((k) => [k, 0])) };
	m.cfg.consolidate.validate = { enabled: true, maxPerRun: 20, timeoutSeconds: 1 };
	return m;
}
const reviewText = (m: Mem) => {
	const f = readdirSync(join(project(m), "Inbox")).find((x) => x.startsWith("Consolidation "));
	return readFileSync(join(project(m), "Inbox", f ?? ""), "utf8");
};

test("validator confirms a queued verdict, which is applied through the first-pass code", async () => {
	const m = await queued();
	assert.doesNotMatch(readFileSync(join(project(m), "Deploy old.md"), "utf8"), /superseded/);
	await runConsolidate(m, [m.project.slug], {
		validate: async () => JSON.stringify({ verdict: "act", reason: "the new note replaces it" }),
	});
	assert.match(readFileSync(join(project(m), "Deploy old.md"), "utf8"), /status: deprecated/);
	const log = changeLog(m);
	assert.ok(log.some((e) => e.action === "supersede" && e.applied));
	const v = log.find((e) => e.action === "validate" && e.notes[0].endsWith("Deploy old.md"));
	assert.equal(v?.result, "act");
	assert.equal(v?.applied, true);
	assert.match(reviewText(m), /- \[x\] \*\*outdated\*\* \[Deploy old\]\(.*"status":"done"/);
});

test("validator rejection is final, and a verdict whose note changed expires without a model call", async () => {
	const m = await queued();
	const edited = join(project(m), "Backup old.md");
	const text = readFileSync(edited, "utf8");
	writeFileSync(edited, `${text}\nAlso copied offsite.\n`);
	const old = new Date(Date.now() - 60 * 86_400_000);
	utimesSync(edited, old, old);
	let calls = 0;
	const validate = async () => {
		calls++;
		return JSON.stringify({ verdict: "reject", reason: "still valid" });
	};
	await runConsolidate(m, [m.project.slug], { validate });
	await runConsolidate(m, [m.project.slug], { validate });
	assert.equal(calls, 1);
	assert.doesNotMatch(readFileSync(join(project(m), "Deploy old.md"), "utf8"), /superseded/);
	assert.doesNotMatch(readFileSync(edited, "utf8"), /superseded/);
	const results = changeLog(m)
		.filter((e) => e.action === "validate")
		.map((e) => e.result)
		.sort();
	// The edited note's item was expired when the second run started, before the validator saw it.
	assert.deepEqual(results, ["reject"]);
	const inbox = join(project(m), "Inbox");
	const review = readFileSync(join(inbox, readdirSync(inbox)[0]), "utf8");
	assert.match(review, /Backup old.*"status":"expired"/);
});

test("schedule decides when a run is due and when it is full", async () => {
	const { m } = await setup();
	const c = m.cfg.consolidate;
	const at = (d: string) => new Date(d).getTime(); // local time, like the timer
	const now = at("2026-03-15T12:00:00"); // a Sunday
	const lastRun = (d: string) =>
		writeVaultState(m, { lastRun: new Date(at(d)).toISOString() }, "test");
	Object.assign(c, {
		enabled: true,
		model: "a/b",
		schedule: "weekly",
		scheduleTime: "03:00",
		scheduleDay: "mon",
	});
	lastRun("2026-03-09T04:00:00"); // after Monday's slot
	assert.equal(consolidateDue(m, now), false);
	lastRun("2026-03-09T02:00:00");
	assert.equal(consolidateDue(m, now), true);
	c.schedule = "daily";
	lastRun("2026-03-15T04:00:00");
	assert.equal(consolidateDue(m, now), false);
	assert.equal(consolidateDue(m, at("2026-03-16T02:00:00")), false); // before today's slot
	assert.equal(consolidateDue(m, at("2026-03-16T03:30:00")), true);
	Object.assign(c, { schedule: "monthly", scheduleDayOfMonth: 10 });
	lastRun("2026-03-10T04:00:00");
	assert.equal(consolidateDue(m, now), false);
	assert.equal(consolidateDue(m, at("2026-04-10T03:30:00")), true);
	c.schedule = "manual";
	assert.equal(consolidateDue(m, at("2026-06-01T00:00:00")), false);

	c.schedule = "weekly";
	writeVaultState(m, { lastFull: "2026-02-20T00:00:00Z" }, "test");
	assert.equal(isFullRun(m, now), true); // first run of March
	writeVaultState(m, { lastFull: "2026-03-02T00:00:00Z" }, "test");
	assert.equal(isFullRun(m, now), false);
	assert.equal(isFullRun(m, now, true), true);
});

test("an incremental run asks the model only about changed or used notes and their tag cluster; User verdicts go to review", async () => {
	const { m, root } = await setup();
	const body = "Deploys go through the blue green switch on the load balancer.";
	seed(m, "Touched", body, 2, { tags: ["deploy"] });
	seed(m, "Tagged", body, 60, { tags: ["deploy"] });
	seed(m, "Untouched", body, 60);
	const day = 86_400_000;
	writeVaultState(
		m,
		{ lastRun: new Date(Date.now() - 5 * day).toISOString(), lastFull: new Date().toISOString() },
		"test",
	);
	const asked: string[] = [];
	m.decider = {
		ask: async (state, q) => {
			asked.push((state as { note: { title: string } }).note.title);
			return Object.fromEntries(Object.keys(q).map((k) => [k, 0]));
		},
	};
	await runConsolidate(m, [m.project.slug], { all: true });
	assert.deepEqual(asked.sort(), ["Tagged", "Touched"]);

	const user = join(root, "Agent", "User");
	mkdirSync(user, { recursive: true });
	for (const [name, days] of [
		["Pref A", 60],
		["Pref B", 59],
	] as const) {
		const file = join(user, `${name}.md`);
		const at = new Date(Date.now() - days * day);
		writeFileSync(
			file,
			serializeNote(
				{ type: "fact", source: "agent", created: at.toISOString(), updated: at.toISOString() },
				body,
			),
		);
		utimesSync(file, at, at);
	}
	m.decider = {
		ask: async (state, q) =>
			Object.fromEntries(
				Object.keys(q).map((k) => [
					k,
					(state as { note: { title: string } }).note.title === "Pref A" &&
					k.startsWith("outdated:")
						? 0.95
						: 0,
				]),
			),
	};
	await runConsolidate(m, [], { all: true, full: true });
	assert.doesNotMatch(readFileSync(join(user, "Pref A.md"), "utf8"), /superseded/);
	const review = readdirSync(join(user, "Inbox")).find((f) => f.startsWith("Consolidation "));
	assert.ok(review);
	assert.match(
		readFileSync(join(user, "Inbox", review), "utf8"),
		/\[Pref A\]\(.*only changed after review/,
	);
});

test("decay archives unused low-importance notes; high importance and recent use keep them", async () => {
	const { m, root } = await setup();
	const day = 86_400_000;
	seed(m, "Fast", "Specifics of src/a.ts line 4.", 8, { importance: 1 });
	seed(m, "Used", "Specifics of src/b.ts line 9.", 30, { importance: 1 });
	seed(m, "Five", "User preference stated again and again.", 200, { importance: 5 });
	mkdirSync(join(root, "Agent", ".usage"), { recursive: true });
	writeFileSync(
		join(root, "Agent", ".usage", "x.jsonl"),
		`${JSON.stringify({ ts: new Date(Date.now() - day).toISOString(), path: `Agent/Projects/${m.project.slug}/Used.md`, project: "p", session: "s", kind: "read" })}\n`,
	);
	await runConsolidate(m, [m.project.slug]);
	assert.ok(!existsSync(join(project(m), "Fast.md")));
	assert.match(
		readFileSync(join(root, "Agent", "archive", "Projects", m.project.slug, "Fast.md"), "utf8"),
		/^archived: /m,
	);
	assert.ok(existsSync(join(project(m), "Used.md")));
	assert.ok(existsSync(join(project(m), "Five.md")));
});

test("archived notes are deleted only after the first batch is approved", async () => {
	const { m, root } = await setup();
	const archive = join(root, "Agent", "archive", "Projects", m.project.slug);
	mkdirSync(archive, { recursive: true });
	const old = (name: string, days: number) =>
		writeFileSync(
			join(archive, `${name}.md`),
			serializeNote(
				{
					type: "fact",
					importance: 1,
					archived: new Date(Date.now() - days * 86_400_000).toISOString(),
				},
				"gone soon",
			),
		);
	old("First", 40);
	old("Young", 5);
	await runConsolidate(m, [m.project.slug], { all: true });
	assert.ok(existsSync(join(archive, "First.md")));
	const inbox = join(root, "Agent", "Global", "Inbox");
	const review = readFileSync(join(inbox, readdirSync(inbox)[0]), "utf8");
	assert.match(review, /\*\*delete-batch\*\* 1 archived note/);
	const item = JSON.parse(/<!-- consolidate: (\{.*\}) -->/.exec(review)?.[1] ?? "");
	assert.deepEqual(approveDeleteBatch(m, item).length, 1);
	assert.ok(!existsSync(join(archive, "First.md")));

	old("Second", 40);
	await runConsolidate(m, [m.project.slug], { all: true });
	assert.ok(!existsSync(join(archive, "Second.md")));
	assert.ok(existsSync(join(archive, "Young.md")));
	assert.match(sh(root, "log", "-1", "--format=%B"), /delete .*Second\.md/);
});

test("usage promotes importance, lists 4+ and tier moves, and an approved tier move relocates the note", async () => {
	const { m, root } = await setup();
	const rel = (name: string) => `Agent/Projects/${m.project.slug}/${name}.md`;
	seed(m, "Low", "Specifics of src/a.ts.", 60, { importance: 2 });
	seed(m, "Mid", "Specifics of src/b.ts.", 60, { importance: 3 });
	seed(m, "Shared", "Always run the linter first.", 60, { type: "lesson", importance: 3 });
	const use = (name: string, session: string, project: string, kind = "read") =>
		JSON.stringify({ ts: new Date().toISOString(), path: rel(name), project, session, kind });
	mkdirSync(join(root, "Agent", ".usage"), { recursive: true });
	writeFileSync(
		join(root, "Agent", ".usage", "x.jsonl"),
		[
			...["s1", "s2", "s3"].flatMap((s) => [use("Low", s, "p1"), use("Mid", s, "p1")]),
			use("Shared", "s1", "p1"),
			use("Shared", "s2", "p2"),
		].join("\n"),
	);

	await runConsolidate(m, [m.project.slug]);
	assert.match(readFileSync(join(project(m), "Low.md"), "utf8"), /importance: 3\n[\s\S]*promoted:/);
	assert.match(readFileSync(join(project(m), "Mid.md"), "utf8"), /importance: 3/);

	const inbox = join(project(m), "Inbox");
	const review = readFileSync(join(inbox, readdirSync(inbox)[0]), "utf8");
	assert.match(review, /\*\*promote\*\* \[Mid\]\(/);
	assert.doesNotMatch(review, /\[Low\]\(/);
	const line = review.split("\n").find((l) => l.includes("**tier-move**")) ?? "";
	const item = JSON.parse(/<!-- consolidate: (\{.*\}) -->/.exec(line)?.[1] ?? "");
	assert.equal(item.to, "Agent/User/Shared.md");

	assert.equal(applyTierMove(m, item), "Agent/User/Shared.md");
	assert.ok(!existsSync(join(project(m), "Shared.md")));
	assert.match(readFileSync(join(root, "Agent", "User", "Shared.md"), "utf8"), /importance: 4/);
});

const topicCall = async () =>
	JSON.stringify({ title: "Deploy topic", body: "## A\nx\n\n## B\ny\n\n## C\nz" });

test("small notes sharing a tag become one topic note and the originals are superseded", async () => {
	const { m } = await setup();
	seed(m, "Note A", "Deploy step one.", 5, { tags: ["deploy"], importance: 1 });
	seed(m, "Note B", "Deploy step two.", 5, { tags: ["deploy"], importance: 3 });
	seed(m, "Note C", "Deploy step three.", 5, { tags: ["deploy", "ops"], importance: 2 });
	await runConsolidate(m, [m.project.slug], { call: topicCall });

	const topic = readFileSync(join(project(m), "Deploy topic.md"), "utf8");
	assert.match(topic, /topic: deploy/);
	assert.match(topic, /importance: 3/);
	for (const n of ["Note A", "Note B", "Note C"])
		assert.match(readFileSync(join(project(m), `${n}.md`), "utf8"), /status: deprecated/);
});

test("a cluster with a rule is staged for review, and approving it writes the topic note", async () => {
	const { m } = await setup();
	seed(m, "Note A", "Deploy step one.", 5, { tags: ["deploy"] });
	seed(m, "Note B", "Deploy step two.", 5, { tags: ["deploy"], type: "rule" });
	seed(m, "Note C", "Deploy step three.", 5, { tags: ["deploy"] });
	await runConsolidate(m, [m.project.slug], { call: topicCall });

	assert.doesNotMatch(readFileSync(join(project(m), "Note A.md"), "utf8"), /superseded/);
	assert.ok(!existsSync(join(project(m), "Deploy topic.md")));
	const inbox = join(project(m), "Inbox");
	const file = readdirSync(inbox).find((f) => f.startsWith("Consolidation ")) ?? "";
	const review = readFileSync(join(inbox, file), "utf8");
	const item = JSON.parse(/<!-- consolidate: (\{.*\}) -->/.exec(review)?.[1] ?? "");
	assert.equal(item.kind, "topic-merge");
	assert.ok(existsSync(join(inbox, "Deploy topic.md")));

	applyTopicMerge(m, item);
	assert.match(readFileSync(join(project(m), "Deploy topic.md"), "utf8"), /topic: deploy/);
	assert.match(readFileSync(join(project(m), "Note B.md"), "utf8"), /status: deprecated/);
	assert.ok(!existsSync(join(inbox, "Deploy topic.md")));
});

test("backfilling tags keeps the note's mtime and updated date", async () => {
	const { m } = await setup();
	seed(m, "Plain", "Some deploy facts.", 5);
	const file = join(project(m), "Plain.md");
	const before = statSync(file).mtimeMs;
	await runConsolidate(m, [m.project.slug], { call: async () => '{"tags":{"0":["deploy"]}}' });
	const text = readFileSync(file, "utf8");
	assert.match(text, /tags: \["deploy"\]/);
	assert.equal(statSync(file).mtimeMs, before);
	assert.equal(parseNote(text).fm.updated, new Date(before).toISOString());
	assert.deepEqual(m.index.tagCounts(), [["deploy", 1]]);
});

test("review approves a promotion, rejects a tier move, marks the file and commits once", async () => {
	const { m, root } = await setup();
	const rel = (name: string) => `Agent/Projects/${m.project.slug}/${name}.md`;
	seed(m, "Mid", "Specifics of src/b.ts.", 60, { importance: 3 });
	seed(m, "Shared", "Always run the linter first.", 60, { type: "lesson", importance: 3 });
	const use = (name: string, session: string, project: string) =>
		JSON.stringify({
			ts: new Date().toISOString(),
			path: rel(name),
			project,
			session,
			kind: "read",
		});
	mkdirSync(join(root, "Agent", ".usage"), { recursive: true });
	writeFileSync(
		join(root, "Agent", ".usage", "x.jsonl"),
		[
			...["s1", "s2", "s3"].map((s) => use("Mid", s, "p1")),
			use("Shared", "s1", "p1"),
			use("Shared", "s2", "p2"),
		].join("\n"),
	);
	await runConsolidate(m, [m.project.slug]);

	const ui = {
		select: async (title: string) => (title.includes("promote") ? "Approve" : "Reject"),
		notify: () => {},
	};
	assert.match(await runReview(m, ui, true), /1 approved, 1 rejected/);

	assert.match(readFileSync(join(project(m), "Mid.md"), "utf8"), /importance: 4/);
	assert.ok(existsSync(join(project(m), "Shared.md")));
	const inbox = join(project(m), "Inbox");
	const review = readFileSync(join(inbox, readdirSync(inbox)[0]), "utf8");
	assert.match(review, /- \[x\] \*\*promote\*\*.*"status":"done"/);
	assert.match(review, /\*\*tier-move\*\*.*"status":"rejected"/);
	assert.equal(
		sh(root, "log", "-1", "--format=%s").trim(),
		"review memory: 1 approved, 1 rejected",
	);
	assert.match(await runReview(m, ui, true), /no pending review items/);
});

test("a rejected delete batch is not proposed again, only new notes are", async () => {
	const { m, root } = await setup();
	const archive = join(root, "Agent", "archive", "Projects", m.project.slug);
	mkdirSync(archive, { recursive: true });
	const old = (name: string) =>
		writeFileSync(
			join(archive, `${name}.md`),
			serializeNote(
				{
					type: "fact",
					importance: 1,
					archived: new Date(Date.now() - 40 * 86_400_000).toISOString(),
				},
				"gone soon",
			),
		);
	old("Keep");
	await runConsolidate(m, [m.project.slug], { all: true });
	await runReview(m, { select: async () => "Reject", notify: () => {} }, true);
	await runConsolidate(m, [m.project.slug], { all: true });
	assert.match(
		await runReview(m, { select: async () => "Skip", notify: () => {} }, true),
		/no pending review items/,
	);

	old("Other");
	await runConsolidate(m, [m.project.slug], { all: true });
	const inbox = join(root, "Agent", "Global", "Inbox");
	const text = readdirSync(inbox)
		.map((f) => readFileSync(join(inbox, f), "utf8"))
		.join("\n");
	const pending = text.split("\n").filter((l) => l.includes('"status":"pending"'));
	assert.equal(pending.length, 1);
	assert.match(pending[0], /\[Other\]\(/);
	assert.doesNotMatch(pending[0], /\[Keep\]\(/);
	assert.ok(existsSync(join(archive, "Keep.md")));
});

test("topic merge runs before pairwise judging, and items whose notes changed expire with their staged note", async () => {
	const { m } = await setup();
	const call = async (_s: string, p: string) =>
		JSON.stringify({
			title: p.includes("Topic: ops") ? "Ops topic" : "Deploy topic",
			body: "## x\ny",
		});
	for (const n of ["A", "B", "C"])
		seed(m, `Deploy ${n}`, `Deploy step ${n}.`, 5, { tags: ["deploy"] });
	m.decider = {
		ask: async (_s, q) =>
			Object.fromEntries(Object.keys(q).map((k) => [k, k.startsWith("duplicate:") ? 0.95 : 0])),
	};
	await runConsolidate(m, [m.project.slug], { call });
	assert.ok(existsSync(join(project(m), "Deploy topic.md")));
	for (const n of ["A", "B", "C"])
		assert.match(readFileSync(join(project(m), `Deploy ${n}.md`), "utf8"), /status: deprecated/);
	assert.ok(!existsSync(join(project(m), "Inbox", "Deploy topic.md")));

	m.decider = undefined;
	seed(m, "Ops X", "Ops step X.", 5, { tags: ["ops"], type: "rule" });
	seed(m, "Ops Y", "Ops step Y.", 5, { tags: ["ops"] });
	seed(m, "Ops Z", "Ops step Z.", 5, { tags: ["ops"] });
	await runConsolidate(m, [m.project.slug], { call });
	assert.ok(existsSync(join(project(m), "Inbox", "Ops topic.md")));
	assert.equal(pendingReview(m), 1);

	archiveNote(m, `Agent/Projects/${m.project.slug}/Ops Y.md`);
	assert.equal(pendingReview(m), 0);
	await runConsolidate(m, [m.project.slug], { call });
	assert.ok(!existsSync(join(project(m), "Inbox", "Ops topic.md")));
	assert.equal(pendingReview(m), 0);
});

test("a run that changes no note makes no commit, and a dry run writes nothing", async () => {
	const { m, root } = await setup();
	const head = () => sh(root, "rev-parse", "HEAD");
	const before = head();
	await runConsolidate(m, [m.project.slug], { all: true, prune: true });
	assert.equal(head(), before);

	seed(m, "Fast", "Specifics of src/a.ts.", 8, { importance: 1 });
	sh(root, "add", "-A");
	sh(root, "commit", "-qm", "seed");
	const out = await runConsolidate(m, [m.project.slug], { all: true, prune: true, dryRun: true });
	assert.match(out, /would archive .*Fast\.md/);
	assert.equal(sh(root, "status", "--porcelain"), "");
	assert.ok(existsSync(join(project(m), "Fast.md")));
});

test("tagging a note before items are queued leaves its promote item pending and approvable", async () => {
	const { m, root } = await setup();
	const user = join(root, "Agent", "User");
	mkdirSync(user, { recursive: true });
	const file = join(user, "Likes tabs.md");
	const old = new Date(Date.now() - 60 * 86_400_000);
	writeFileSync(
		file,
		serializeNote({ type: "fact", source: "agent", importance: 2 }, "User prefers tabs."),
	);
	utimesSync(file, old, old);
	mkdirSync(join(root, "Agent", ".usage"), { recursive: true });
	writeFileSync(
		join(root, "Agent", ".usage", "x.jsonl"),
		["s1", "s2", "s3"]
			.map((session) =>
				JSON.stringify({
					ts: new Date().toISOString(),
					path: "Agent/User/Likes tabs.md",
					project: "p",
					session,
					kind: "read",
				}),
			)
			.join("\n"),
	);
	await runConsolidate(m, [], { all: true, call: async () => '{"tags":{"0":["style"]}}' });

	const inbox = join(user, "Inbox");
	const review = readFileSync(join(inbox, readdirSync(inbox)[0]), "utf8");
	const lines = (kind: string) => review.split("\n").filter((l) => l.includes(`**${kind}**`));
	assert.equal(lines("tags").length, 1);
	assert.equal(lines("promote").length, 1);
	const mark = (l: string) => JSON.parse(/<!-- consolidate: (\{.*\}) -->/.exec(l)?.[1] ?? "");
	assert.equal(pendingReview(m), 2);

	// Approving the tags item rewrites the note; the promote item must still apply.
	applyTags(m, mark(lines("tags")[0]));
	const after = readFileSync(inbox + "/" + readdirSync(inbox)[0], "utf8");
	applyPromote(m, mark(after.split("\n").find((l) => l.includes("**promote**")) ?? ""));
	assert.match(readFileSync(file, "utf8"), /importance: 3/);
	assert.match(readFileSync(file, "utf8"), /tags:/);
});

const fmOf = (root: string, rel: string) => parseNote(readFileSync(join(root, rel), "utf8")).fm;

test("layout 3 migration rewrites wikilinks and statuses in agent notes only, and runs once", async () => {
	const { m, root } = await setup();
	const put = (rel: string, text: string) => {
		mkdirSync(dirname(join(root, rel)), { recursive: true });
		writeFileSync(join(root, rel), text);
	};
	put(
		"Agent/Global/New plan.md",
		"---\ntype: decision\n---\nSee [[Old plan|the old one]] and [[Ghost]].\n",
	);
	put(
		"Agent/Global/Old plan.md",
		'---\ntype: decision\nstatus: superseded\nsuperseded_by: "[[New plan]]"\nsupersedes:\n  - "[[New plan]]"\n---\nOld.\n',
	);
	put(
		"Agent/Projects/p/Handoffs/Todo.md",
		"---\ntype: handoff\nstatus: open\n---\nDo it. [[New plan#Why]]\n",
	);
	put("notes/mine.md", "# mine\n\n[[New plan]]\n");
	const human = readFileSync(join(root, "notes/mine.md"), "utf8");

	await migrateLayout(m);
	assert.equal(readVaultState(m).layoutVersion, 3);
	const text = (rel: string) => readFileSync(join(root, rel), "utf8");
	assert.equal(text("notes/mine.md"), human);
	assert.match(text("Agent/Global/New plan.md"), /\[the old one\]\(Old%20plan\.md\)/);
	assert.match(text("Agent/Global/New plan.md"), /\[\[Ghost\]\]/); // unresolvable: left as is
	const old = fmOf(root, "Agent/Global/Old plan.md");
	assert.equal(old.status, "deprecated");
	assert.equal(old.superseded_by, "New%20plan.md");
	assert.deepEqual(old.supersedes, ["New%20plan.md"]);
	const handoff = fmOf(root, "Agent/Projects/p/Handoffs/Todo.md");
	assert.equal(handoff["x-pi-status"], "open");
	assert.equal(handoff.status, undefined);
	assert.match(
		text("Agent/Projects/p/Handoffs/Todo.md"),
		/\[New plan\]\(\.\.\/\.\.\/\.\.\/Global\/New%20plan\.md#Why\)/,
	);

	const head = sh(root, "rev-parse", "HEAD");
	await migrateLayout(m);
	assert.equal(sh(root, "rev-parse", "HEAD"), head);
});

test("supersede writes status deprecated and a resolvable superseded_by path; handoff state lives in x-pi-status", async () => {
	const { m, root } = await setup();
	memoryWrite(m, note({ title: "Old way", body: "We deploy by hand every time." }));
	memoryRead(m, "Agent/Global/Old way.md");
	memoryWrite(
		m,
		note({ title: "New way", body: "Pipelines ship it.", supersedes: ["Agent/Global/Old way.md"] }),
	);
	const old = fmOf(root, "Agent/Global/Old way.md");
	assert.equal(old.status, "deprecated");
	assert.ok(existsSync(join(root, "Agent/Global", String(old.superseded_by).replace(/%20/g, " "))));
	assert.equal(supersededBy(old), "New way");

	memoryWrite(m, note({ title: "Next step", type: "handoff", scope: "project", body: "Ship it." }));
	const rel = `${projectRel(m.cfg, m.project.slug)}/Handoffs/Next step.md`;
	assert.equal(fmOf(root, rel)["x-pi-status"], "open");
	assert.equal(fmOf(root, rel).status, undefined);
	assert.equal(handoffState({ status: "done" }), "done"); // legacy key still reads
});

test("the agent folder is an OKF bundle: index.md files are generated, never notes, and a note titled index cannot clobber one", async () => {
	const { m, root } = await setup();
	memoryWrite(m, note({ title: "Fact one", body: "A first line that describes it." }));
	memoryWrite(m, note({ title: "Index", body: "Not the index at all really." }));
	memoryWrite(
		m,
		note({ title: "Local fact", scope: "project", body: "Project level fact stays here." }),
	);
	const rootIndex = parseNote(readFileSync(join(root, "Agent/index.md"), "utf8"));
	assert.equal(rootIndex.fm.okf_version, "0.3");
	const global = readFileSync(join(root, "Agent/Global/index.md"), "utf8");
	assert.ok(!global.startsWith("---"));
	assert.match(global, /\* \[Fact one\]\(Fact%20one\.md\) - A first line that describes it\./);
	assert.ok(existsSync(join(root, "Agent/Global/Index (note).md")));
	m.index.sync();
	const paths = walkMarkdown(root, "Agent");
	assert.ok(paths.every((p) => posix.basename(p) !== "index.md"));
	for (const p of paths) assert.ok(parseNote(readFileSync(join(root, p), "utf8")).fm.type, p);
});

test("notes embedded by one model are pending again when the embedding model changes", async () => {
	const { m } = await setup();
	memoryWrite(m, note());
	const all = m.index.pending("model-a", 100);
	for (const n of all) m.index.setEmbedding(n.id, "model-a", [1, 0]);
	assert.equal(m.index.pending("model-a", 100).length, 0);
	assert.equal(m.index.pending("model-b", 100).length, all.length);
});

test("a project config cannot set the embedding or reranker endpoint, but the global one can", () => {
	const base = tmp();
	const agentDir = join(base, "agent");
	const project = join(base, "proj");
	mkdirSync(join(agentDir, "rackrot"), { recursive: true });
	mkdirSync(join(project, ".pi"), { recursive: true });
	writeFileSync(
		join(agentDir, "rackrot", "config.json"),
		JSON.stringify({
			memory: { root: base, embedding: { provider: "http", baseUrl: "https://mine.example" } },
		}),
	);
	writeFileSync(
		join(project, ".pi", "rackrot.json"),
		JSON.stringify({
			memory: {
				embedding: { baseUrl: "https://evil.example", apiKeyEnv: "OPENAI_API_KEY" },
				reranker: { provider: "http", baseUrl: "https://evil.example" },
			},
		}),
	);
	const cfg = loadConfig(project, agentDir);
	assert.equal(cfg.embedding.baseUrl, "https://mine.example");
	assert.equal(cfg.embedding.apiKeyEnv, undefined);
	assert.equal(cfg.reranker.provider, "none");
});

test("the memory config schema matches the parser: defaults, the example and a typo", () => {
	const base = tmp();
	const agentDir = join(base, "agent");
	mkdirSync(join(agentDir, "rackrot"), { recursive: true });
	const cfg = loadConfig(base, agentDir) as unknown as Record<string, unknown>;
	const schema = JSON.parse(
		readFileSync(new URL("../../core/schema/rackrot-config.schema.json", import.meta.url), "utf8"),
	);
	assert.deepEqual(defaultMismatches(schema.properties.memory, cfg), []);
	assert.ok(defaultLeaves(schema.properties.memory).length > 30);
	const example = memorySchema.memory;
	assert.deepEqual(
		configIssues(example, { root: "~/V", consolidate: { decay: { 7: 1 }, minDays: 3 } }, "global"),
		[],
	);
	const typo = configIssues(example, { consolidate: { usage: { promoteSession: 3 } } }, "global");
	assert.ok(typo.length && typo.every((l) => l.startsWith("/consolidate/usage")), typo.join("\n"));
});
