import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { writeAtomic } from "@rackrot/pi-core/atomic";
import { hashText, parseNote, setField } from "@rackrot/pi-core/frontmatter";
import { walkMarkdown } from "@rackrot/pi-core/fs";
import { handoffState, linkTo, relPath } from "./note.ts";
import type { Memory } from "./tools.ts";
import { agentRel, projectRel, tierDir } from "./vault.ts";

export const INDEX_START = "<!-- memory:index:start -->";
export const INDEX_END = "<!-- memory:index:end -->";
const SUMMARY_CHARS = 120;
const BLOCK = new RegExp(`${INDEX_START}[\\s\\S]*?${INDEX_END}`);

/** The Overview text outside the index markers, and the index block (empty when absent). */
export function splitIndex(body: string): { prose: string; index: string } {
	const index = BLOCK.exec(body)?.[0] ?? "";
	return { prose: body.replace(BLOCK, "").trim(), index };
}

export const emptyIndex = () => `${INDEX_START}\n${INDEX_END}`;

/** Frontmatter `summary`, else the first body line that is not a heading, cut to ~120 characters. */
export function summary(fm: Record<string, unknown>, body: string): string {
	const s =
		typeof fm.summary === "string"
			? fm.summary
			: (body.split("\n").find((l) => l.trim() && !l.startsWith("#")) ?? "");
	const one = s.replace(/\s+/g, " ").trim();
	return one.length > SUMMARY_CHARS ? `${one.slice(0, SUMMARY_CHARS - 3)}...` : one;
}

function buildIndex(m: Memory): string {
	const dir = projectRel(m.cfg, m.project.slug);
	const groups: Record<string, { sort: string; line: string }[]> = {};
	for (const path of walkMarkdown(m.cfg.root, dir)) {
		const rel = path.slice(dir.length + 1);
		if (rel === "Overview.md") continue;
		const { fm, body } = parseNote(readFileSync(join(m.cfg.root, path), "utf8"));
		const name = posix.basename(path, ".md");
		const folder = rel.split("/")[0];
		const group =
			{ Decisions: "Decisions", Log: "Log", Handoffs: "Handoffs (open first)" }[folder] ?? "Other";
		const state = handoffState(fm);
		const status = group.startsWith("Handoffs") && state ? ` (${state})` : "";
		const text = summary(fm, body);
		// Handoffs: open before done, then A-Z. Log: by creation time (reversed below). Others: A-Z.
		const sort =
			group === "Log"
				? String(fm.created ?? name)
				: group.startsWith("Handoffs")
					? `${state === "open" ? 0 : 1}${name}`
					: name;
		(groups[group] ??= []).push({
			sort,
			line: `- ${linkTo(posix.join(dir, "Overview.md"), path, name)}${status}${text ? ` — ${text}` : ""}`,
		});
	}
	const order = ["Decisions", "Log", "Handoffs (open first)", "Other"];
	const sections = order
		.filter((g) => groups[g])
		.map(
			(g) =>
				`### ${g}\n${groups[g]
					.sort((a, b) => (a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0) * (g === "Log" ? -1 : 1))
					.map((x) => x.line)
					.join("\n")}`,
		);
	return sections.length
		? `${INDEX_START}\n## Notes\n${sections.join("\n")}\n${INDEX_END}`
		: emptyIndex();
}

/**
 * Rebuilds the marked note index in the project's Overview.md, leaving everything outside the
 * markers alone, and counts the write in frontmatter `summary-changes` (reset by the summary
 * worker). Called after every project write/archive, and without counting (`count` false) just
 * before each commit, so concurrent sessions leave the committed index matching the files.
 */
export function refreshIndex(m: Memory, count = true) {
	refreshOverview(m, count);
	refreshFolderIndexes(m, [projectRel(m.cfg, m.project.slug)]);
}

function refreshOverview(m: Memory, count: boolean) {
	const rel = posix.join(projectRel(m.cfg, m.project.slug), "Overview.md");
	const abs = join(m.cfg.root, rel);
	if (!existsSync(abs)) return;
	const old = readFileSync(abs, "utf8");
	const block = buildIndex(m);
	const withBlock = BLOCK.test(old)
		? old.replace(BLOCK, () => block)
		: `${old.trimEnd()}\n\n${block}\n`;
	const changes = Number(parseNote(old).fm["summary-changes"]) || 0;
	const next = count ? setField(withBlock, "summary-changes", changes + 1) : withBlock;
	if (next === old) return;
	writeAtomic(abs, next);
	// Keep the stale-write guard quiet for our own edit, but never mask a human's: only follow
	// the ledger when it matched the file we just replaced.
	if (m.hashes.get(rel) === hashText(old)) m.hashes.set(rel, hashText(next));
	m.index.indexFile(rel);
	m.sync.mark(rel, m.project.slug);
}

const OKF_VERSION = "0.3";

/** Body of a folder's `index.md`: a section per subfolder, one `* [Title](path) - description` line per note. */
function folderIndexBody(m: Memory, dir: string): string {
	const sections = new Map<string, string[]>();
	for (const path of walkMarkdown(m.cfg.root, dir).sort()) {
		const { fm } = parseNote(readFileSync(join(m.cfg.root, path), "utf8"));
		const rest = path.slice(dir.length + 1);
		const section = rest.includes("/") ? rest.split("/")[0] : "Notes";
		const title = typeof fm.title === "string" && fm.title ? fm.title : posix.basename(path, ".md");
		const desc =
			typeof fm.description === "string" ? fm.description.replace(/\s+/g, " ").trim() : "";
		const line = `* [${title}](${relPath(posix.join(dir, "index.md"), path)})${desc ? ` - ${desc}` : ""}`;
		sections.set(section, [...(sections.get(section) ?? []), line]);
	}
	return [...sections].map(([s, lines]) => `# ${s}\n\n${lines.join("\n")}`).join("\n\n");
}

/** The root index: keeps existing frontmatter (OKF), else declares `okf_version`. */
function rootIndexText(m: Memory, abs: string, root: string): string {
	const folders: string[] = [];
	const projects: string[] = [];
	const dirs = (rel: string) =>
		existsSync(join(m.cfg.root, rel))
			? readdirSync(join(m.cfg.root, rel), { withFileTypes: true })
					.filter((e) => e.isDirectory() && !e.name.startsWith("."))
					.map((e) => e.name)
					.sort()
			: [];
	const projectsRel = projectRel(m.cfg, "");
	for (const d of dirs(root))
		if (`${root}/${d}` !== projectsRel) folders.push(`* [${d}](${encodeURIComponent(d)}/)`);
	for (const d of dirs(projectsRel))
		projects.push(`* [${d}](${relPath(`${root}/index.md`, `${projectsRel}/${d}`)}/)`);
	const body = [
		folders.length && `# Folders\n\n${folders.join("\n")}`,
		projects.length && `# Projects\n\n${projects.join("\n")}`,
	]
		.filter(Boolean)
		.join("\n\n");
	const old = existsSync(abs) ? readFileSync(abs, "utf8") : "";
	const fm = /^---\r?\n[\s\S]*?\r?\n---[ \t]*\r?\n/.exec(old)?.[0];
	return `${fm ?? `---\nokf_version: "${OKF_VERSION}"\ntitle: pi-memory\ndescription: Long-term notes written by pi coding agents (decisions, rules, facts, lessons, handoffs), per project and for the user.\n---\n`}\n${body}\n`;
}

/**
 * Regenerates the OKF `index.md` of each folder in `dirs` (no frontmatter) and the root one of the
 * agent folder (OKF bundle root). Writes only what changed; never lists `index.md` itself.
 */
export function refreshFolderIndexes(m: Memory, dirs: string[]) {
	const write = (rel: string, text: string, label: string) => {
		const abs = join(m.cfg.root, rel);
		if (existsSync(abs) && readFileSync(abs, "utf8") === text) return;
		writeAtomic(abs, text);
		m.sync.mark(rel, label);
	};
	const root = agentRel(m.cfg);
	const labelOf = (dir?: string) =>
		dir === projectRel(m.cfg, m.project.slug) ? m.project.slug : "global";
	for (const dir of dirs) {
		if (!existsSync(join(m.cfg.root, dir))) continue;
		const body = folderIndexBody(m, dir);
		write(posix.join(dir, "index.md"), `${body}\n`, labelOf(dir));
	}
	if (existsSync(join(m.cfg.root, root)))
		write(
			`${root}/index.md`,
			rootIndexText(m, join(m.cfg.root, root, "index.md"), root),
			labelOf(dirs[0]),
		);
}

/** Every tier and project folder plus the root index; for migration and consolidation. */
export function refreshAllIndexes(m: Memory) {
	const projects = projectRel(m.cfg, "");
	const slugs = existsSync(join(m.cfg.root, projects))
		? readdirSync(join(m.cfg.root, projects), { withFileTypes: true })
				.filter((e) => e.isDirectory())
				.map((e) => `${projects}/${e.name}`)
		: [];
	refreshFolderIndexes(m, [tierDir(m.cfg, "global", ""), tierDir(m.cfg, "user", ""), ...slugs]);
}
