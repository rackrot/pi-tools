import { existsSync, readdirSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";

/** Directories never indexed or walked. */
const SKIP_DIRS = new Set([".obsidian", ".git", ".trash", "node_modules"]);

/** True when `child` is `parent` or inside it. */
export function inside(parent: string, child: string): boolean {
	const r = relative(parent, child);
	return r === "" || (r !== ".." && !r.startsWith(`..${sep}`) && !isAbsolute(r));
}

/** Names OKF reserves for generated folder files; a note can never be called this. */
export const isReservedName = (name: string) => /^(index|log)$/i.test(name);

/** Vault-relative paths of every .md file under `dir` (relative to `root`), skipping tool folders and the OKF-reserved `index.md` and `log.md`, which are generated files, never notes. */
export function walkMarkdown(root: string, dir = ""): string[] {
	const out: string[] = [];
	const visit = (rel: string) => {
		const abs = join(root, rel);
		if (!existsSync(abs)) return;
		for (const e of readdirSync(abs, { withFileTypes: true })) {
			const child = rel ? `${rel}/${e.name}` : e.name;
			if (e.isDirectory()) {
				if (!SKIP_DIRS.has(e.name)) visit(child);
			} else if (e.isFile() && e.name.endsWith(".md") && !isReservedName(e.name.slice(0, -3)))
				out.push(child);
		}
	};
	visit(dir);
	return out;
}
