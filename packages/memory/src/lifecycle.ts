import type { Frontmatter } from "@rackrot/pi-core/frontmatter";
import type { ConsolidateConfig } from "./config.ts";
import { importance } from "./note.ts";
import type { Memory } from "./tools.ts";
import { readUses } from "./usage.ts";

const DAY = 86_400_000;

/** Latest recorded use of each note across all hosts, in ms. */
export function lastUsed(m: Memory): Map<string, number> {
	const out = new Map<string, number>();
	for (const u of readUses(m)) out.set(u.path, Math.max(out.get(u.path) ?? 0, Date.parse(u.ts)));
	return out;
}

/**
 * Stored importance minus decay for the days since the note was last used or edited (the latest of
 * its recorded use, its `updated` frontmatter and `fallbackMs`, its file mtime). The decay is the
 * largest `cfg.decay` threshold reached. Stored 5 and pinned notes never fall below 4 (or their
 * stored value when that is lower); handoffs and the Overview do not decay. May go below 1.
 */
export function effectiveImportance(
	fm: Frontmatter,
	lastUseMs: number | undefined,
	fallbackMs: number,
	now: number,
	cfg: Pick<ConsolidateConfig, "decay">,
): number {
	const stored = importance(fm);
	if (fm.type === "handoff" || fm.type === "overview") return stored;
	const updated = Date.parse(String(fm.updated));
	const since = Math.max(lastUseMs ?? 0, Number.isNaN(updated) ? 0 : updated, fallbackMs);
	const days = (now - since) / DAY;
	const decay = Object.entries(cfg.decay)
		.filter(([d]) => days >= Number(d))
		.reduce((max, [, points]) => Math.max(max, points), 0);
	const floor = stored === 5 || fm.pin === true ? Math.min(stored, 4) : -Infinity;
	return Math.max(stored - decay, floor);
}
