import assert from "node:assert/strict";
import { test } from "node:test";
import { ALL_ON, classify } from "../src/guard.ts";

test("git is blocked once per exact command, then allowed on resend", () => {
	const seen = new Set<string>();
	assert.equal(classify("git status", seen).kind, "block");
	assert.equal(classify("git   status ", seen).kind, "allow");
	assert.equal(classify("git log", seen).kind, "block");
});

test("git is found behind chains, wrappers, paths and bash -c", () => {
	for (const cmd of [
		"cd src && git commit -m x",
		"FOO=1 git add .",
		"env GIT_PAGER=cat git diff",
		"/usr/bin/git log | head",
		`bash -c 'git reset --hard'`,
	]) {
		assert.equal(classify(cmd, new Set()).kind, "block", cmd);
	}
	assert.equal(classify("echo git commit", new Set()).kind, "allow");
	assert.equal(classify("jj log -r 'description(glob:\"*git*\")'", new Set()).kind, "allow");
});

test("jj push and other hard-to-undo commands need confirmation, even after global flags", () => {
	for (const cmd of [
		"jj git push -b main",
		"jj -R /repo --color never git push",
		"jj op restore abc",
		"jj rebase -r x --ignore-immutable",
		"jj st && jj util gc",
	]) {
		assert.equal(classify(cmd, new Set()).kind, "confirm", cmd);
	}
	assert.equal(classify("jj git fetch", new Set()).kind, "allow");
	assert.equal(classify("jj describe -m 'git push notes'", new Set()).kind, "allow");
});

test("later lines, shell keywords, wrappers with options, backticks and eval are still seen", () => {
	for (const cmd of [
		"jj log\ngit commit -m x",
		"if true; then git commit -m x; fi",
		"{ git status; }",
		"! git diff --quiet",
		"sudo -u root git push",
		"timeout 5 git status",
		"echo `git push`",
		"eval 'git commit'",
		"jj st # don't\ngit add .",
	]) {
		assert.equal(classify(cmd, new Set()).kind, "block", cmd);
	}
	for (const cmd of ["jj st\njj git push", "nice jj git push", "jj st \\\n && jj git push"]) {
		assert.equal(classify(cmd, new Set()).kind, "confirm", cmd);
	}
	assert.equal(classify("jj describe -m 'line one\ngit push later'", new Set()).kind, "allow");
	assert.equal(classify("jj describe -m '--ignore-working-copy'", new Set()).kind, "allow");
});

test("--ignore-working-copy is blocked on mutating jj commands only", () => {
	assert.equal(classify("jj --ignore-working-copy log", new Set()).kind, "allow");
	assert.equal(classify("jj op log --ignore-working-copy", new Set()).kind, "allow");
	assert.equal(classify("jj describe --ignore-working-copy -m x", new Set()).kind, "block");
});

test("a disabled guard lets its command through while the others still fire", () => {
	const off = { ...ALL_ON, confirmPush: false };
	assert.equal(classify("jj git push", new Set(), off).kind, "allow");
	assert.equal(classify("jj util gc", new Set(), off).kind, "confirm");
	assert.equal(classify("git status", new Set(), { ...ALL_ON, gitNudge: false }).kind, "allow");
});
