import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { hostname } from "node:os";
import { writeAtomic } from "@rackrot/pi-core/atomic";
import { hashText } from "@rackrot/pi-core/frontmatter";
import type { callModel } from "@rackrot/pi-core/model-call";
import { Lease, readJsonFile } from "@rackrot/pi-core/schema";
import { textCaller } from "@rackrot/pi-core/structured";
import type { WikiConfig } from "./config.ts";
import {
	buildTranscript,
	type IngestDeps,
	type IngestResult,
	ingestSession,
	readSession,
} from "./ingest.ts";
import { Failed, Queue } from "./schemas.ts";
import { META, metaPath, readState, type Wiki } from "./wiki.ts";

export const DEFAULT_MAX_CHARS = 120_000;
/** A lease older than this belonged to a dead drain; it is refreshed before every session. */
const LEASE_TTL_MS = 10 * 60_000;

export interface Failure {
	at: string;
	reasons: string[];
}
export const failedPath = (w: Wiki) => metaPath(w, "failed.json");
export const readFailed = (w: Wiki) => readJsonFile(failedPath(w), Failed) ?? {};
export const readQueue = (w: Wiki) => readJsonFile(metaPath(w, "queue.json"), Queue) ?? [];

function recordFailure(w: Wiki, id: string, reasons: string[], at: Date) {
	writeAtomic(
		failedPath(w),
		`${JSON.stringify({ ...readFailed(w), [id]: { at: at.toISOString(), reasons } }, null, "\t")}\n`,
	);
}

/** Removes a session from the queue; retries when another session enqueues between read and write. */
export function dequeue(w: Wiki, id: string) {
	const path = metaPath(w, "queue.json");
	for (let attempt = 0; ; attempt++) {
		if (!existsSync(path)) return;
		const text = readFileSync(path, "utf8");
		const queue = readJsonFile(path, Queue) ?? [];
		try {
			writeAtomic(
				path,
				`${JSON.stringify(
					queue.filter((q) => q.id !== id),
					null,
					"\t",
				)}\n`,
				hashText(text),
			);
			return;
		} catch (e) {
			if (attempt >= 3) throw e;
		}
	}
}

const leasePath = (w: Wiki) => metaPath(w, "lease.json");
const leaseBody = (holder: string) => JSON.stringify({ holder, ts: Date.now() });

/** Exclusive create of `.pi-wiki/lease.json`; an expired lease is removed and taken over (mirrors pi-memory's `acquireLease`). */
export function acquireLease(w: Wiki, holder: string): boolean {
	mkdirSync(`${w.dir}/${META}`, { recursive: true });
	for (let attempt = 0; attempt < 2; attempt++) {
		try {
			writeAtomic(leasePath(w), leaseBody(holder), null);
			return true;
		} catch (e) {
			if (!(e as Error).message.startsWith("exists")) throw e;
			let ts = 0;
			try {
				ts = readJsonFile(leasePath(w), Lease)?.ts ?? 0;
			} catch {}
			if (Date.now() - ts <= LEASE_TTL_MS) return false;
			rmSync(leasePath(w), { force: true });
		}
	}
	return false;
}

export function releaseLease(w: Wiki, holder: string) {
	try {
		if (readJsonFile(leasePath(w), Lease)?.holder === holder) rmSync(leasePath(w), { force: true });
	} catch {}
}

export interface DrainOptions {
	/** Transcript characters per run; the rest stays queued. Default 120000. */
	maxChars?: number;
	/** Report what would be processed; writes nothing and calls no model. */
	dryRun?: boolean;
}

export interface DrainReport {
	/** Lines for the user, one per session. */
	lines: string[];
	processed: number;
	left: number;
	/** The run ended early (model error or spent budget), so the queue is not fully ingested. */
	stopped: boolean;
}

/**
 * Ingests queued sessions oldest first under a lease, until the character budget is spent (the
 * first session always runs, so a long one cannot block the queue). A session leaves the queue
 * only after it is applied or fails for good; a model error stops the run and leaves it queued.
 */
export async function drainQueue(
	w: Wiki,
	deps: IngestDeps,
	opts: DrainOptions = {},
): Promise<DrainReport> {
	const budget = opts.maxChars ?? DEFAULT_MAX_CHARS;
	const holder = `${process.pid}:${randomUUID()}`;
	if (!opts.dryRun && !acquireLease(w, holder))
		return {
			lines: ["another drain holds the lease; exiting"],
			processed: 0,
			left: 0,
			stopped: true,
		};
	const lines: string[] = [];
	let used = 0;
	let processed = 0;
	let stopped = false;
	try {
		const queue = [...readQueue(w)].sort((a, b) => a.at.localeCompare(b.at));
		for (const item of queue) {
			const short = item.id.slice(0, 8);
			const done = (msg: string) => lines.push(`${short}: ${msg}`);
			if (readState(w).processed[item.id]) {
				done("already ingested");
				if (!opts.dryRun) dequeue(w, item.id);
				continue;
			}
			if (item.host && item.host !== hostname() && !(item.file && existsSync(item.file))) {
				done(`written on ${item.host}; left queued for that host`);
				continue;
			}
			if (!item.file || !existsSync(item.file)) {
				done("session file is missing");
				if (!opts.dryRun) {
					recordFailure(w, item.id, ["session file is missing"], deps.now ?? new Date());
					dequeue(w, item.id);
				}
				continue;
			}
			const entries = readSession(item.file);
			const size = buildTranscript(entries).text.length;
			if (processed > 0 && used + size > budget) {
				lines.push(`budget of ${budget} characters reached; the rest stays queued`);
				stopped = true;
				break;
			}
			if (opts.dryRun) {
				done(`would ingest (${size} characters)`);
				used += size;
				processed++;
				continue;
			}
			writeAtomic(leasePath(w), leaseBody(holder));
			let r: IngestResult;
			try {
				r = await ingestSession(w, deps, { id: item.id, entries });
			} catch (e) {
				done(`model error, left queued: ${(e as Error).message}`);
				stopped = true;
				break;
			}
			used += size;
			processed++;
			if (r.status === "failed") recordFailure(w, item.id, r.reasons, deps.now ?? new Date());
			dequeue(w, item.id);
			done(
				r.status === "applied"
					? `ingested ${r.pages.length} page(s)`
					: r.status === "failed"
						? `failed: ${r.reasons.join("; ")}`
						: `${r.status}: ${r.reason}`,
			);
		}
	} finally {
		if (!opts.dryRun) releaseLease(w, holder);
	}
	return { lines, processed, left: readQueue(w).length, stopped };
}

/** Ingest dependencies for production: pi-core `callModel` with `wiki.model` (a concrete model, never the session's). */
export function modelDeps(cfg: WikiConfig, host: Parameters<typeof callModel>[0]): IngestDeps {
	const ref = cfg.model;
	if (!ref)
		throw new Error("wiki.model is not set (a concrete provider/model; aliases are not allowed)");
	return {
		modelName: ref.model,
		agentDir: cfg.agentDir,
		model: textCaller(host, ref, { maxTokens: 12_000, timeoutSeconds: 300 }),
	};
}
