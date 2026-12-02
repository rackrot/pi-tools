import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { hostname } from "node:os";
import { dirname, join, posix } from "node:path";
import { writeAtomic } from "@rackrot/pi-core/atomic";
import { Type } from "typebox";
import Value from "typebox/value";
import type { Memory } from "./tools.ts";
import { agentRel, archiveRel } from "./vault.ts";

/** What a use counts for. Injection alone is not a use. */
export const KIND_WEIGHT = { read: 1, search: 0.25, cited: 1 } as const;
export type UseKind = keyof typeof KIND_WEIGHT;

export interface Use {
	ts: string;
	path: string;
	project: string;
	session: string;
	kind: UseKind;
}

const UseLine = Type.Object({
	ts: Type.String(),
	path: Type.String(),
	project: Type.String(),
	session: Type.String(),
	kind: Type.Union(Object.keys(KIND_WEIGHT).map((k) => Type.Literal(k))),
});

const dir = (m: Memory) => posix.join(agentRel(m.cfg), ".usage");
const hostFile = (m: Memory) =>
	posix.join(dir(m), `${hostname().replace(/[^A-Za-z0-9._-]/g, "_") || "host"}.jsonl`);

/** Agent notes only: human vault notes and the archive are not tracked. */
export const tracked = (m: Memory, rel: string) =>
	rel.startsWith(`${agentRel(m.cfg)}/`) &&
	!rel.startsWith(`${archiveRel(m.cfg)}/`) &&
	!rel.slice(agentRel(m.cfg).length + 1).startsWith(".");

/** Appends one line per tracked path to this host's log; git sync commits it with the next commit. */
export function recordUse(m: Memory, kind: UseKind, paths: string[]) {
	const lines = paths
		.filter((p) => tracked(m, p))
		.map(
			(path): Use => ({
				ts: new Date().toISOString(),
				path,
				project: m.project.slug,
				session: m.sessionId ?? "",
				kind,
			}),
		)
		.map((u) => `${JSON.stringify(u)}\n`);
	if (!lines.length) return;
	const rel = hostFile(m);
	mkdirSync(dirname(join(m.cfg.root, rel)), { recursive: true });
	appendFileSync(join(m.cfg.root, rel), lines.join(""));
	m.sync.mark(rel, "usage");
}

const parseLines = (text: string): Use[] =>
	text.split("\n").flatMap((line) => {
		try {
			const u: unknown = JSON.parse(line);
			return Value.Check(UseLine, u) && !Number.isNaN(Date.parse(u.ts)) ? [u as Use] : [];
		} catch {
			return [];
		}
	});

/** Every host's uses, skipping malformed lines. */
export function readUses(m: Memory): Use[] {
	const abs = join(m.cfg.root, dir(m));
	if (!existsSync(abs)) return [];
	return readdirSync(abs)
		.filter((f) => f.endsWith(".jsonl"))
		.flatMap((f) => parseLines(readFileSync(join(abs, f), "utf8")));
}

/** Drops this host's uses older than `days`; other hosts' files are theirs to compact. */
export function compactUses(m: Memory, days = 180) {
	const rel = hostFile(m);
	const abs = join(m.cfg.root, rel);
	if (!existsSync(abs)) return;
	const cutoff = Date.now() - days * 86_400_000;
	const keep = parseLines(readFileSync(abs, "utf8")).filter((u) => Date.parse(u.ts) >= cutoff);
	writeAtomic(abs, keep.map((u) => `${JSON.stringify(u)}\n`).join(""));
	m.sync.mark(rel, "usage");
}
