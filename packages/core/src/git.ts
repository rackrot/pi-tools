import { execFile } from "node:child_process";
import { mkdirSync, realpathSync } from "node:fs";
import { dirname } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);

/** Runs git with an argument array (never a shell) against `dir`; resolves stdout. */
export async function git(dir: string, args: string[]): Promise<string> {
	const { stdout } = await exec("git", ["-C", dir, ...args], {
		env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
		timeout: 120_000,
		maxBuffer: 16 * 1024 * 1024,
	});
	return stdout;
}

/** True when `root` is itself the top of a git work tree. */
export async function isRepoRoot(root: string): Promise<boolean> {
	try {
		return (
			realpathSync((await git(root, ["rev-parse", "--show-toplevel"])).trim()) ===
			realpathSync(root)
		);
	} catch {
		return false;
	}
}

/** `git init -b main`; `separateGitDir` keeps the repository data outside `root` (for synced folders). */
export function gitInit(root: string, separateGitDir?: string) {
	if (separateGitDir) mkdirSync(dirname(separateGitDir), { recursive: true });
	return git(root, [
		"init",
		"-q",
		"-b",
		"main",
		...(separateGitDir ? ["--separate-git-dir", separateGitDir] : []),
	]);
}

/** Trimmed `git config --get key`, or "" when unset. */
export const gitConfig = (root: string, key: string) =>
	git(root, ["config", "--get", key]).then(
		(s) => s.trim(),
		() => "",
	);

/** Stages exactly `paths` and commits only them. Resolves false when none of them changed. */
export async function commitPaths(root: string, paths: string[], message: string) {
	if (!paths.length) return false;
	await git(root, ["add", "--", ...paths]);
	if (!(await git(root, ["diff", "--cached", "--name-only", "--", ...paths])).trim()) return false;
	await git(root, ["commit", "-q", "--only", "-m", message, "--", ...paths]);
	return true;
}
