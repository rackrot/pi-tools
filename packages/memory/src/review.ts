import { readFileSync } from "node:fs";
import { basename, dirname, join, posix } from "node:path";
import { writeAtomic } from "@rackrot/pi-core/atomic";
import { hashText } from "@rackrot/pi-core/frontmatter";
import { walkMarkdown } from "@rackrot/pi-core/fs";
import {
	acquireLease,
	applyPromote,
	applyTags,
	applyTierMove,
	applyTopicMerge,
	applyVerdict,
	approveDeleteBatch,
	expireStale,
	type Item,
	isStale,
	makeRun,
	pendingItems,
	readNote,
	releaseLease,
	removeStaged,
	scopeDirs,
	scopeOf,
	setStatus,
	touchLease,
} from "./consolidate.ts";
import type { Summarize } from "./summary.ts";
import { archiveNote, type Memory } from "./tools.ts";
import { tierDir } from "./vault.ts";

export interface ReviewUi {
	select(title: string, options: string[]): Promise<string | undefined>;
	notify(message: string, level?: "info" | "warning" | "error"): void;
}

/** A pending review item: a consolidation line with its machine-readable mark, or a migration "re-tier?" checklist line. */
interface Entry {
	rel: string;
	line: string;
	text: string;
	item?: Item;
	/** Title of the migrated note, for a migration line. */
	migrated?: string;
}

const MIGRATION = /^- \[ \] re-tier\? (?:\[\[(.+?)\]\]|\[(.+?)\]\()/;
const MARK = /\s<!-- consolidate: \{.*\} -->$/;
const plain = (line: string) =>
	line
		.replace(MARK, "")
		.replace(/^- \[ \] /, "")
		.replace(/\*\*/g, "")
		.slice(0, 400);

/** Every pending item in the Consolidation review files of all scopes and the migration checklists, except stale ones. */
function collect(m: Memory): Entry[] {
	const out: Entry[] = [];
	for (const dir of scopeDirs(m))
		for (const { rel, line, item } of pendingItems(m, dir))
			if (!isStale(m, item)) out.push({ rel, line, text: plain(line), item });
	const inbox = `${tierDir(m.cfg, "global", "")}/Inbox/`;
	for (const rel of walkMarkdown(m.cfg.root, inbox.slice(0, -1)))
		if (posix.basename(rel).startsWith("Migration "))
			for (const line of readFileSync(join(m.cfg.root, rel), "utf8").split("\n")) {
				const hit = MIGRATION.exec(line);
				const migrated = hit?.[1] ?? hit?.[2];
				if (migrated) out.push({ rel, line, text: plain(line), migrated });
			}
	return out;
}

/** How many items `/memory review` would walk. */
export const pendingReview = (m: Memory) => collect(m).length;

/** Ticks a migration line and notes what was decided. */
function closeMigration(m: Memory, e: Entry, note: string) {
	const abs = join(m.cfg.root, e.rel);
	const old = readFileSync(abs, "utf8");
	writeAtomic(
		abs,
		old.replace(e.line, () => `${e.line.replace("- [ ]", "- [x]")} (${note})`),
		hashText(old),
	);
	m.index.indexFile(e.rel);
	m.sync.mark(e.rel, "review");
}

/** Moves a migrated Global note to User/, keeping its subfolders and importance. */
function moveToUser(m: Memory, e: Entry) {
	const global = tierDir(m.cfg, "global", "");
	const rel = walkMarkdown(m.cfg.root, global).find(
		(p) => !p.startsWith(`${global}/Inbox/`) && basename(p, ".md") === e.migrated,
	);
	if (!rel) throw new Error(`no note titled ${e.migrated} left in Global/`);
	const to = posix.join(tierDir(m.cfg, "user", ""), rel.slice(global.length + 1));
	applyTierMove(m, { notes: [rel], before: [readNote(m, rel).hash], to }, { raise: false });
}

/** Carries out an approved item through the same code the consolidation steps use. */
async function approve(m: Memory, item: Item, entry: Entry, call?: Summarize) {
	const { slug, tier } = scopeOf(m, dirname(dirname(entry.rel)));
	const run = makeRun(m, slug, tier, { call });
	const [rel] = item.notes;
	switch (item.kind) {
		case "delete-batch":
			approveDeleteBatch(m, item);
			break;
		case "promote":
			applyPromote(m, item);
			break;
		case "tier-move":
			applyTierMove(m, item);
			break;
		case "tags":
			applyTags(m, item);
			break;
		case "topic-merge":
			applyTopicMerge(m, item);
			break;
		case "archive-important":
			if (readNote(m, rel).hash !== item.before[0])
				throw new Error(`${rel} changed since it was proposed`);
			archiveNote(m, rel);
			break;
		default: {
			const notes = item.notes.map((p) => readNote(m, p));
			if (notes.some((n, i) => n.hash !== item.before[i]))
				throw new Error("a note changed since the verdict was queued");
			const [n, other] = notes;
			const v = { kind: item.kind, p: item.p, other: other?.rel };
			if (!(await applyVerdict(run, v, n, other, "approved in review")))
				throw new Error("the change failed; see the change log");
		}
	}
	// Applying may have refreshed this line's hashes (see consolidate.ts refreshPending): mark the current one.
	const now = pendingItems(m, dirname(dirname(entry.rel))).find(
		(p) =>
			p.rel === entry.rel && p.item.kind === item.kind && p.item.notes.join() === item.notes.join(),
	);
	setStatus(
		run,
		entry.rel,
		now?.line ?? entry.line,
		now?.item ?? item,
		"done",
		"approved",
		"review",
	);
}

/** Marks an item rejected so it is not asked again; a staged topic note is removed. */
function reject(m: Memory, item: Item, entry: Entry) {
	const { slug, tier } = scopeOf(m, dirname(dirname(entry.rel)));
	if (item.kind === "topic-merge" && typeof item.to === "string") removeStaged(m, item.to);
	setStatus(makeRun(m, slug, tier), entry.rel, entry.line, item, "rejected", "rejected", "review");
}

/**
 * Walks the pending review items one by one: approve applies it, reject marks it so it is not asked
 * again, skip leaves it. Takes the consolidation lease; ends with one commit. Without a UI it only lists.
 */
export async function runReview(
	m: Memory,
	ui: ReviewUi,
	hasUI: boolean,
	call?: Summarize,
): Promise<string> {
	if (!hasUI) {
		const pending = collect(m);
		return pending.length
			? `${pending.length} pending review item(s); /memory review needs the interactive UI to act on them:\n${pending.map((e) => `- ${e.text}`).join("\n")}`
			: "no pending review items";
	}
	const holder = `${process.pid}:review`;
	if (!acquireLease(m, holder)) return "another run holds the lease; try again later";
	const original = m.project;
	let approved = 0;
	let rejected = 0;
	try {
		expireStale(m);
		const entries = collect(m);
		if (!entries.length) return "no pending review items";
		let left = entries.length;
		for (const e of entries) {
			touchLease(m);
			const choice = await ui.select(
				`Review ${entries.length - left + 1}/${entries.length}: ${e.text}`,
				e.migrated ? ["Move to User", "Keep in Global", "Skip"] : ["Approve", "Reject", "Skip"],
			);
			if (choice === undefined) break; // Escape stops the walk
			if (choice === "Skip") {
				left--;
				continue;
			}
			try {
				if (e.migrated) {
					if (choice === "Move to User") moveToUser(m, e);
					closeMigration(m, e, choice === "Move to User" ? "moved to User" : "kept in Global");
					choice === "Move to User" ? approved++ : rejected++;
				} else if (e.item) {
					if (choice === "Approve") {
						const { slug, tier } = scopeOf(m, dirname(dirname(e.rel)));
						if (tier === "project") m.project = { slug };
						await approve(m, e.item, e, call);
						approved++;
					} else {
						reject(m, e.item, e);
						rejected++;
					}
				}
				left--;
			} catch (err) {
				ui.notify(`${e.text.slice(0, 80)}: ${(err as Error).message}`, "warning");
				left--;
			}
		}
		if (approved + rejected)
			await m.sync.commit(`review memory: ${approved} approved, ${rejected} rejected`);
		return `review: ${approved} approved, ${rejected} rejected, ${entries.length - approved - rejected} left pending`;
	} finally {
		m.project = original;
		releaseLease(m, holder);
	}
}
