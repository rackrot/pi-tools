import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyBash } from "../src/tool-nudge/classify.ts";

const tool = (c: string) => classifyBash(c)?.tool;

test("plain file reads, one-file sed -i and whole-file writes name the built-in tool", () => {
	assert.equal(tool("cat src/a.ts"), "read");
	assert.equal(tool("head -n 20 src/a.ts"), "read");
	assert.equal(tool("sed -n '10,40p' src/a.ts"), "read");
	assert.match(classifyBash("sed -n '10,40p' a.ts")?.reason ?? "", /offset: 10, limit: 31/);
	assert.equal(tool("sed -i 's/a/b/g' src/a.ts"), "edit");
	assert.equal(tool("echo hi > out.txt"), "write");
	assert.equal(tool("cat > out.txt <<'EOF'\nx\nEOF"), "write");
	// the jj extension prefixes bash commands with an export list
	assert.equal(tool("export JJ_EDITOR=false GIT_TERMINAL_PROMPT=0; cat a.ts"), "read");
});

test("anything bash does better is left alone", () => {
	for (const c of [
		"cat a.ts | jq .",
		"cat a.ts b.ts",
		"cat *.ts",
		"sed -i 's/a/b/' *.ts",
		"sed -i 's/a/b/' a.ts b.ts",
		"tail -f log.txt",
		"sed -n '1p;5p' a.ts",
		"cat a.ts > b.ts",
		"echo hi >> out.txt",
		"ls && cat a.ts",
	])
		assert.equal(classifyBash(c), undefined, c);
});
