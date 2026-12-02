import { existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { writeAtomic } from "@rackrot/pi-core/atomic";
import {
	hashText,
	mapFrontmatter,
	parseNote,
	serializeNote,
	setField,
} from "@rackrot/pi-core/frontmatter";
import { walkMarkdown } from "@rackrot/pi-core/fs";
import { acquireLease, readVaultState, releaseLease, writeVaultState } from "./consolidate.ts";
import { linkTo, relPath } from "./note.ts";
import { refreshAllIndexes } from "./overview.ts";
import type { Memory } from "./tools.ts";
import { agentRel, isSharedTier, nearest, type Tier, tierDir, titleIndex } from "./vault.ts";

const LAYOUT = 2;
const LINKS_LAYOUT = 3;
const QUESTION =
	"Is the note a preference about how the user wants work done (as opposed to a fact about tools or the environment)?";

/**
 * Moves agent notes still loose in the agent folder (layout 1) into `User/` or `Global/`, once per
 * vault: `layoutVersion` in `Agent/.consolidate/state.json` records it. Needs the consolidation lease
 * (skips quietly while another run holds it) and makes one commit, `migrate memory layout v2`.
 * Notes the decision model is unsure about, or all of them without a model, go to Global and are
 * listed in `Global/Inbox/Migration <date>.md` as a plain checklist.
 */
export async function migrateLayout(m: Memory): Promise<string> {
	const first = await migrateTiers(m);
	return `${first}; ${await migrateLinks(m)}`;
}

const layoutVersion = (m: Memory) => Number(readVaultState(m).layoutVersion) || 0;

async function migrateTiers(m: Memory): Promise<string> {
	const done = "layout is already version 2 or later";
	if (layoutVersion(m) >= LAYOUT) return done;
	const holder = `${process.pid}:migrate`;
	if (!acquireLease(m, holder)) return "another run holds the lease; migration will retry later";
	try {
		await m.sync.pull();
		if (layoutVersion(m) >= LAYOUT) return done;
		const global = `${tierDir(m.cfg, "global", m.project.slug)}/`;
		const user = `${tierDir(m.cfg, "user", m.project.slug)}/`;
		const loose = walkMarkdown(m.cfg.root, agentRel(m.cfg)).filter(
			(p) => isSharedTier(m.cfg, p) && !p.startsWith(global) && !p.startsWith(user),
		);
		const agent = `${agentRel(m.cfg)}/`;
		const flagged: string[] = [];
		let toUser = 0;
		for (const from of loose) {
			let tier: Tier = "global";
			let reason = "no decision model";
			if (m.decider) {
				try {
					const { title, body } = {
						title: posix.basename(from, ".md"),
						...parseNote(readFileSync(join(m.cfg.root, from), "utf8")),
					};
					const p =
						(
							await m.decider.ask(
								{ note: { title, body: body.slice(0, 600) } },
								{ user: { question: QUESTION } },
							)
						).user ?? 0;
					if (p >= 0.9) tier = "user";
					if (p > 0.1 && p < 0.9) reason = `the decision model was unsure (p=${p.toFixed(2)})`;
					else reason = "";
				} catch (e) {
					reason = `the decision model failed: ${(e as Error).message}`;
				}
			}
			let to = posix.join(tierDir(m.cfg, tier, m.project.slug), from.slice(agent.length));
			if (existsSync(join(m.cfg.root, to))) to = to.replace(/\.md$/, ` ${Date.now()}.md`);
			mkdirSync(join(m.cfg.root, dirname(to)), { recursive: true });
			renameSync(join(m.cfg.root, from), join(m.cfg.root, to));
			m.index.remove(from);
			m.index.indexFile(to);
			m.hashes.delete(from);
			m.sync.mark(from, "migrate");
			m.sync.mark(to, "migrate", true);
			if (tier === "user") toUser++;
			if (reason)
				flagged.push(
					`- [ ] re-tier? ${linkTo(posix.join(global, "Inbox", "x.md"), to, posix.basename(to, ".md"))} (now Global): ${reason}`,
				);
		}
		const now = new Date().toISOString();
		if (flagged.length) {
			const rel = posix.join(global, "Inbox", `Migration ${now.slice(0, 10)}.md`);
			const text = serializeNote(
				{ type: "reference", created: now, updated: now, source: "migrate" },
				`# Migration ${now.slice(0, 10)}\n\nMoved to Global/; move any that are user preferences to User/ by hand.\n\n${flagged.join("\n")}`,
			);
			mkdirSync(join(m.cfg.root, dirname(rel)), { recursive: true });
			writeAtomic(
				join(m.cfg.root, rel),
				text,
				existsSync(join(m.cfg.root, rel))
					? hashText(readFileSync(join(m.cfg.root, rel), "utf8"))
					: null,
			);
			m.index.indexFile(rel);
			m.sync.mark(rel, "migrate");
		}
		writeVaultState(m, { layoutVersion: LAYOUT }, "migrate");
		await m.sync.commit("migrate memory layout v2");
		m.index.sync();
		return `migrated ${loose.length} notes (${toUser} to User, ${loose.length - toUser} to Global, ${flagged.length} flagged)`;
	} finally {
		releaseLease(m, holder);
	}
}

const WIKILINK = /(?<!!)\[\[([^\]|#\n]+?)(?:#([^\]|\n]*))?(?:\|([^\]\n]*))?\]\]/g;

/** `[[Title|alias]]` links of a note body as relative markdown links; those that resolve to no note stay as written. */
function rewriteWikilinks(text: string, fromRel: string, titles: Map<string, string[]>): string {
	return text.replace(WIKILINK, (all, title: string, heading?: string, alias?: string) => {
		const to = nearest(titles.get(title.trim()), fromRel);
		if (!to) return all;
		const link = linkTo(fromRel, to, alias?.trim() || title.trim());
		return heading ? `${link.slice(0, -1)}#${encodeURIComponent(heading.trim())})` : link;
	});
}

/** One note, migrated to layout 3: links, `superseded_by`/`supersedes`, and the lifecycle and handoff `status` values. */
function migrateNoteText(text: string, rel: string, titles: Map<string, string[]>): string {
	const { fm } = parseNote(text);
	let next = text;
	const by = fm.superseded_by;
	const target = (ref: string) => {
		const t = /^\[\[([^\]|#]+?)(?:[|#].*)?\]\]$/.exec(ref.trim())?.[1];
		const to = t && nearest(titles.get(t.trim()), rel);
		return to ? JSON.stringify(relPath(rel, to)) : undefined;
	};
	const byPath = typeof by === "string" ? target(by) : undefined;
	if (byPath) next = setField(next, "superseded_by", byPath);
	if (fm.status === "superseded") next = setField(next, "status", "deprecated");
	next = mapFrontmatter(next, (f) => {
		let key = "";
		const lines = f.split(/\r?\n/).flatMap((line) => {
			const k = /^([\w-]+):/.exec(line)?.[1];
			if (k) key = k;
			const item = /^(\s+-\s*)(["'])(\[\[.*\]\])\2\s*$/.exec(line);
			if (key === "supersedes" && item)
				return `${item[1]}${target(item[3]) ?? item[2] + item[3] + item[2]}`;
			if (/^status:\s*(open|done)\s*$/.test(line))
				return "x-pi-status" in fm ? [] : line.replace(/^status:/, "x-pi-status:");
			return line;
		});
		return lines.join("\n");
	});
	const head = next.length - parseNote(next).body.length;
	return next.slice(0, head) + rewriteWikilinks(next.slice(head), rel, titles);
}

/**
 * Layout 3 (Open Knowledge Format): rewrites `[[Title]]` links in agent notes (body, `superseded_by`,
 * `supersedes`) to relative markdown links, `status: superseded` to `deprecated` and a handoff's
 * `status: open|done` to `x-pi-status`, then regenerates the folder indexes. Only files under the agent
 * folder change; a link to no known note stays as written. Same gating and lease as the layout 2 move.
 */
async function migrateLinks(m: Memory): Promise<string> {
	const done = "layout is already version 3";
	if (layoutVersion(m) >= LINKS_LAYOUT) return done;
	const holder = `${process.pid}:migrate`;
	if (!acquireLease(m, holder))
		return "another run holds the lease; link migration will retry later";
	try {
		await m.sync.pull();
		if (layoutVersion(m) >= LINKS_LAYOUT) return done;
		const titles = titleIndex(m.cfg.root);
		let changed = 0;
		for (const rel of walkMarkdown(m.cfg.root, agentRel(m.cfg))) {
			const abs = join(m.cfg.root, rel);
			const old = readFileSync(abs, "utf8");
			const next = migrateNoteText(old, rel, titles);
			if (next === old) continue;
			writeAtomic(abs, next, hashText(old));
			if (m.hashes.has(rel)) m.hashes.set(rel, hashText(next));
			m.index.indexFile(rel);
			m.sync.mark(rel, "migrate");
			changed++;
		}
		refreshAllIndexes(m);
		writeVaultState(m, { layoutVersion: LINKS_LAYOUT }, "migrate");
		await m.sync.commit("migrate memory layout v3");
		m.index.sync();
		return `rewrote links in ${changed} notes`;
	} finally {
		releaseLease(m, holder);
	}
}
