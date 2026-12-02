import { readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";
import { type ParsedNote, parseNote } from "@rackrot/pi-core/frontmatter";
import { walkMarkdown } from "@rackrot/pi-core/fs";
import { effectiveImportance, lastUsed } from "./lifecycle.ts";
import { handoffState, supersededBy } from "./note.ts";
import { splitIndex } from "./overview.ts";
import type { Memory } from "./tools.ts";
import { agentRel, isSharedTier, projectRel, tierDir } from "./vault.ts";

const HINT =
	"Long-term memory is available (memory_search, memory_read, memory_write, memory_archive, memory_sync). Search before writing, read before updating, never store secrets.";
const OVERVIEW_CHARS = 3000;
const PINNED_CHARS = 1500;

const title = (path: string) => posix.basename(path, ".md");

/** Parsed notes by absolute path, reused while the file's mtime is unchanged. */
const parsed = new Map<string, { mtime: number; note: ParsedNote }>();

function readNote(abs: string): ParsedNote {
	const mtime = statSync(abs).mtimeMs;
	const hit = parsed.get(abs);
	if (hit?.mtime === mtime) return hit.note;
	const note = parseNote(readFileSync(abs, "utf8"));
	parsed.set(abs, { mtime, note });
	return note;
}

/**
 * The section for this turn. Built once and then reused: a section that changes mid-session
 * (every project write rewrites the Overview index) changes the system prompt hash, which
 * Magic Context and provider prompt caches treat as a cache break. Rebuild with `resetInjection`
 * when the cache is broken anyway (compaction) or the session changes.
 */
export const injectionFor = (m: Memory) => (m.injection ??= buildInjection(m));
export const resetInjection = (m: Memory) => {
	m.injection = undefined;
};

/**
 * The text added to the system prompt: a tool hint, the project Overview, open handoffs and
 * pinned notes, cut to `injectBudgetChars`. Survives compaction because it is returned every turn.
 */
export function buildInjection(m: Memory): string {
	const { cfg } = m;
	const mine = `${projectRel(cfg, m.project.slug)}/`;
	let left = cfg.injectBudgetChars - HINT.length;
	const parts = [HINT];
	const add = (text: string, cap: number) => {
		const t =
			text.length > Math.min(cap, left)
				? `${text.slice(0, Math.max(0, Math.min(cap, left) - 3))}...`
				: text;
		if (left <= 0 || !t.trim()) return;
		parts.push(t);
		left -= t.length;
	};

	const read = (rel: string) => readNote(join(cfg.root, rel));
	const notes = walkMarkdown(cfg.root, agentRel(cfg))
		.filter((p) => p.startsWith(mine) || isSharedTier(cfg, p))
		.map((path) => ({ path, ...read(path) }));

	const overview = notes.find((n) => n.path === `${mine}Overview.md`);
	if (overview) {
		// Prose first, index last, so the cap cuts the index first. A bare stub is not worth the tokens.
		const { prose, index } = splitIndex(overview.body);
		if (prose.replace(/^#.*$/gm, "").trim() || index.includes("- ["))
			add(
				`## Project overview (${overview.path})\n${prose}${index ? `\n\n${index}` : ""}`,
				OVERVIEW_CHARS,
			);
	}

	const handoffs = notes.filter(
		(n) =>
			n.path.startsWith(`${mine}Handoffs/`) && handoffState(n.fm) === "open" && !supersededBy(n.fm),
	);
	if (handoffs.length)
		add(
			`## Open handoffs\n${handoffs.map((n) => `- ${title(n.path)} (${n.path})`).join("\n")}`,
			left,
		);

	// User notes that are still important come first, pinned or not; then the other pinned notes.
	const userDir = `${tierDir(cfg, "user", m.project.slug)}/`;
	const used = lastUsed(m);
	const now = Date.now();
	const current = (x: (typeof notes)[number]) => !supersededBy(x.fm) && x.path !== overview?.path;
	const user = notes
		.filter(
			(x) => x.path.startsWith(userDir) && !x.path.startsWith(`${userDir}Inbox/`) && current(x),
		)
		.map((x) => ({
			x,
			score: effectiveImportance(
				x.fm,
				used.get(x.path),
				statSync(join(cfg.root, x.path)).mtimeMs,
				now,
				cfg.consolidate,
			),
		}))
		.filter((e) => e.score >= 4)
		.sort((a, b) => b.score - a.score || title(a.x.path).localeCompare(title(b.x.path)))
		.map((e) => e.x);
	const pinned = notes.filter((x) => x.fm.pin === true && current(x) && !user.includes(x));
	m.injected = [
		...(overview ? [overview.path] : []),
		...handoffs.map((n) => n.path),
		...user.map((n) => n.path),
		...pinned.map((n) => n.path),
	];
	for (const n of user)
		add(`## User: ${title(n.path)} (${n.path})\n${n.body.trim()}`, PINNED_CHARS);
	for (const n of pinned)
		add(`## Pinned: ${title(n.path)} (${n.path})\n${n.body.trim()}`, PINNED_CHARS);
	return parts.join("\n\n");
}
