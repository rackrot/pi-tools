import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { writeAtomic } from "@rackrot/pi-core/atomic";
import { isRepoRoot } from "@rackrot/pi-core/git";
import { stringify } from "yaml";
import { refreshIndexes } from "./render.ts";
import { commitWiki, META, readJson, type Wiki } from "./wiki.ts";

/** The starter Obsidian Bases file: tables over the wiki's own frontmatter. Written once, never overwritten. */
export const basesFile = (name: string) =>
	stringify({
		filters: { and: [`file.inFolder(${JSON.stringify(name)})`, 'file.hasProperty("type")'] },
		formulas: {
			needs_review: "if(stale_after, date(stale_after) <= now(), false)",
		},
		properties: {
			"note.type": { displayName: "Type" },
			"formula.needs_review": { displayName: "Needs review" },
		},
		views: [
			{
				type: "table",
				name: "Needs review",
				filters: { and: ["formula.needs_review"] },
				order: ["file.name", "type", "stale_after", "updated"],
			},
			{
				type: "table",
				name: "Unverified",
				filters: { and: ['!file.hasProperty("verified")'] },
				order: ["file.name", "type", "confidence", "updated"],
			},
			{
				type: "table",
				name: "Drafts and deprecated",
				filters: { and: ['status == "draft" || status == "deprecated"'] },
				order: ["file.name", "type", "status", "superseded_by"],
			},
			{
				type: "table",
				name: "By type",
				groupBy: { property: "note.type", direction: "ASC" },
				order: ["file.name", "status", "updated"],
			},
			{
				type: "table",
				name: "Recently updated",
				order: ["file.name", "type", "updated"],
				sort: [{ property: "note.updated", direction: "DESC" }],
			},
		],
	});

/**
 * Creates the wiki folder skeleton: root index, log, Bases file and the metadata folder's
 * gitignore, each only when missing, then commits just those. Safe to re-run. Returns what was
 * done and what the user must fix themselves.
 */
export async function initWiki(
	w: Wiki,
	now = new Date(),
): Promise<{ done: string[]; todo: string[] }> {
	const done: string[] = [];
	const todo: string[] = [];
	const files: [string, string][] = [
		["Wiki.base", basesFile(w.name)],
		[".pi-wiki/.gitignore", "queue.json\nlease.json\nfailed.json\nreview/\n"],
		[
			"log.md",
			`# Update Log\n\n## ${now.toISOString().slice(0, 10)}\n* **Initialization**: Created the wiki.\n`,
		],
	];
	mkdirSync(join(w.dir, META), { recursive: true });
	const created: string[] = [];
	for (const [rel, text] of files) {
		if (existsSync(join(w.dir, rel))) continue;
		writeAtomic(join(w.dir, rel), text, null);
		created.push(rel);
	}
	const hadRoot = existsSync(join(w.dir, "index.md"));
	refreshIndexes(w);
	if (!hadRoot) created.push("index.md");
	done.push(...created.map((c) => `created ${w.name}/${c}`));

	const app = join(w.vault, ".obsidian", "app.json");
	if (existsSync(app)) {
		const j = readJson<Record<string, unknown>>(app, {});
		if (j.useMarkdownLinks !== true || j.newLinkFormat !== "relative")
			todo.push(
				'Obsidian: turn off Settings > Files and links > "Use [[Wikilinks]]" and set "New link format" to "Relative path to file", so links you add by hand stay valid OKF.',
			);
	}
	if (!(await isRepoRoot(w.vault)))
		todo.push(`${w.vault} is not a git repo: the wiki is not versioned (run /memory-init).`);
	else if (await commitWiki(w, created, "wiki: initialize")) done.push("committed");
	return { done, todo };
}
