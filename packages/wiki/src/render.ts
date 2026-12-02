import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { writeAtomic } from "@rackrot/pi-core/atomic";
import { parseNote } from "@rackrot/pi-core/frontmatter";
import { walkMarkdown } from "@rackrot/pi-core/fs";
import { TYPE_DIRS, type Wiki } from "./wiki.ts";

export interface Concept {
	rel: string;
	title: string;
	description: string;
}

/** Every concept: a non-reserved `.md` with a non-empty `type` (OKF 3.2). */
export function concepts(w: Wiki): Concept[] {
	const out: Concept[] = [];
	for (const rel of walkMarkdown(w.dir)) {
		const { fm } = parseNote(readFileSync(join(w.dir, rel), "utf8"));
		if (typeof fm.type !== "string" || !fm.type.trim()) continue;
		const title = typeof fm.title === "string" && fm.title ? fm.title : posix.basename(rel, ".md");
		const description = typeof fm.description === "string" ? fm.description : "";
		out.push({ rel, title, description });
	}
	return out.sort((a, b) => a.title.localeCompare(b.title) || a.rel.localeCompare(b.rel));
}

/** A link target with characters that end a Markdown link percent-encoded. */
const href = (rel: string) => rel.replace(/[ ()]/g, (c) => encodeURIComponent(c));
export const link = (title: string, rel: string) =>
	`[${title.replace(/[[\]]/g, "\\$&")}](${href(rel)})`;
const entry = (c: Concept, from: string) =>
	`* ${link(c.title, posix.relative(from, c.rel))}${c.description ? ` - ${c.description}` : ""}`;

/** A directory index with more entries than this gets one `## <Letter>` section per initial. */
export const SECTION_OVER = 200;
/** `log.md` keeps this many dated sections; older ones move to `log-<year>.md`. */
export const LOG_KEEP = 500;

/** Entry lines, in per-letter sections (concepts are already title-sorted) once past `SECTION_OVER`. */
function entryBlock(list: Concept[], from: string): string {
	if (list.length <= SECTION_OVER) return list.map((c) => entry(c, from)).join("\n");
	const groups = new Map<string, string[]>();
	for (const c of list) {
		const first = c.title.charAt(0).toLocaleUpperCase();
		const k = /\p{L}/u.test(first) ? first : "#";
		groups.set(k, [...(groups.get(k) ?? []), entry(c, from)]);
	}
	return [...groups]
		.sort(([a], [b]) => (a === "#" ? -1 : b === "#" ? 1 : a.localeCompare(b)))
		.map(([k, lines]) => `## ${k}\n\n${lines.join("\n")}`)
		.join("\n\n");
}

const heading = (dir: string) => dir.charAt(0).toUpperCase() + dir.slice(1);
const DIR_ORDER = Object.values(TYPE_DIRS) as string[];

function write(w: Wiki, rel: string, text: string): boolean {
	const abs = join(w.dir, rel);
	if (existsSync(abs) && readFileSync(abs, "utf8") === text) return false;
	mkdirSync(dirname(abs), { recursive: true });
	writeAtomic(abs, text);
	return true;
}

/**
 * Regenerates the code-owned index files from the concepts on disk: the root `index.md` (its
 * existing frontmatter is kept; a new one gets `okf_version`) and one frontmatter-free
 * `index.md` per folder. Returns every index path (wiki-relative) and those that changed.
 */
export function refreshIndexes(w: Wiki): { all: string[]; changed: string[] } {
	const byDir = new Map<string, Concept[]>();
	for (const c of concepts(w)) {
		const dir = posix.dirname(c.rel);
		byDir.set(dir, [...(byDir.get(dir) ?? []), c]);
	}
	const dirs = [...byDir.keys()].sort(
		(a, b) =>
			(DIR_ORDER.indexOf(a) + 1 || 99) - (DIR_ORDER.indexOf(b) + 1 || 99) || a.localeCompare(b),
	);

	const all = ["index.md"];
	const changed: string[] = [];
	const put = (rel: string, text: string) => {
		if (write(w, rel, text)) changed.push(rel);
	};
	for (const dir of dirs) {
		if (dir === ".") continue;
		all.push(`${dir}/index.md`);
		put(`${dir}/index.md`, `# ${heading(dir)}\n\n${entryBlock(byDir.get(dir) ?? [], dir)}\n`);
	}

	const rootPath = join(w.dir, "index.md");
	const fmText = existsSync(rootPath) ? parseNote(readFileSync(rootPath, "utf8")).fmText : "";
	const head =
		fmText ||
		`okf_version: "0.3"\ntitle: ${JSON.stringify(w.name)}\ndescription: ${JSON.stringify("Notes distilled from coding-agent sessions: topics, entities and the sessions they came from.")}`;
	const sections = dirs.map(
		(dir) =>
			`# ${heading(dir === "." ? "Pages" : dir)}\n\n${(byDir.get(dir) ?? []).map((c) => entry(c, ".")).join("\n")}\n`,
	);
	put("index.md", `---\n${head}\n---\n\n${sections.join("\n")}`.replace(/\n+$/, "\n"));
	return { all, changed };
}

const DATE = /^## (\d{4}-\d{2}-\d{2})\s*$/;
const OLDER = /^\* Older entries: /;
const ARCHIVE_LINK = /\[(\d{4})\]\(log-\d{4}\.md\)/g;

interface Section {
	date: string;
	lines: string[];
}

/** Splits a log into its lead lines, dated sections and the years its "Older entries" line links. */
function parseLog(text: string) {
	const pre: string[] = [];
	const sections: Section[] = [];
	const years = new Set<string>();
	for (const line of text.split("\n")) {
		const m = DATE.exec(line);
		if (m) sections.push({ date: m[1], lines: [] });
		else if (OLDER.test(line)) for (const y of line.matchAll(ARCHIVE_LINK)) years.add(y[1]);
		else (sections.at(-1)?.lines ?? pre).push(line);
	}
	return { pre, sections, years };
}

const renderLog = (pre: string[], sections: Section[], years: Set<string>) => {
	const older = [...years].sort().reverse();
	return `${pre.join("\n").trimEnd()}\n${sections
		.map((s) => `\n## ${s.date}\n${s.lines.join("\n").trim()}\n`)
		.join(
			"",
		)}${older.length ? `\n* Older entries: ${older.map((y) => `[${y}](log-${y}.md)`).join(", ")}\n` : ""}`;
};

/** Moves the sections past `LOG_KEEP` (oldest) into `log-<year>.md`, merging into an existing archive. */
function rotateLog(w: Wiki, sections: Section[], years: Set<string>) {
	const moved = sections.splice(LOG_KEEP);
	for (const year of new Set(moved.map((s) => s.date.slice(0, 4)))) {
		const path = join(w.dir, `log-${year}.md`);
		const old = parseLog(existsSync(path) ? readFileSync(path, "utf8") : `# Update Log ${year}\n`);
		for (const s of moved.filter((m) => m.date.startsWith(year))) {
			const have = old.sections.find((o) => o.date === s.date);
			if (have) have.lines = [...have.lines, ...s.lines.filter((l) => !have.lines.includes(l))];
			else old.sections.push(s);
		}
		old.sections.sort((a, b) => b.date.localeCompare(a.date));
		write(w, `log-${year}.md`, renderLog(old.pre, old.sections, new Set()));
		years.add(year);
	}
}

/**
 * Adds bullets under the `## <date>` heading of `log.md` (created when missing), keeping the
 * headings newest first and every other line as written. A bullet already present is not added
 * again, so a retried apply never logs twice. Past `LOG_KEEP` sections the oldest move to
 * `log-<year>.md`, linked from a trailing "Older entries" line. Resolves whether log.md changed.
 */
export function appendLog(w: Wiki, date: string, bullets: string[]): boolean {
	const path = join(w.dir, "log.md");
	const { pre, sections, years } = parseLog(
		existsSync(path) ? readFileSync(path, "utf8") : "# Update Log\n",
	);
	let section = sections.find((s) => s.date === date);
	if (!section) sections.push((section = { date, lines: [] }));
	const body = section.lines.join("\n").trim().split("\n").filter(Boolean);
	section.lines = [...body, ...bullets.filter((b) => !body.includes(b))];
	sections.sort((a, b) => b.date.localeCompare(a.date));
	if (sections.length > LOG_KEEP) rotateLog(w, sections, years);
	return write(w, "log.md", renderLog(pre, sections, years));
}
