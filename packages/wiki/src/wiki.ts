import { existsSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { writeAtomic } from "@rackrot/pi-core/atomic";
import { hashText } from "@rackrot/pi-core/frontmatter";
import { inside } from "@rackrot/pi-core/fs";
import { commitPaths, isRepoRoot } from "@rackrot/pi-core/git";
import type { WikiConfig } from "./config.ts";

/** The `type` of a concept and the folder its pages live in. */
export const TYPE_DIRS = { source: "sources", topic: "topics", entity: "entities" } as const;
export type PageType = keyof typeof TYPE_DIRS;

export interface Wiki {
	/** Vault root (`memory.root`). */
	vault: string;
	/** Folder name under the vault. */
	name: string;
	/** Absolute wiki folder: the OKF bundle root. */
	dir: string;
	maxPages: number;
}

export function openWiki(cfg: WikiConfig): Wiki {
	if (!cfg.root)
		throw new Error("memory.root is not set (or wiki.name collides with the agent folder)");
	return {
		vault: cfg.root,
		name: cfg.name,
		dir: join(cfg.root, cfg.name),
		maxPages: cfg.maxPagesPerIngest,
	};
}

const SLUG = "[a-z0-9]+(?:-[a-z0-9]+)*";
const PAGE_PATH = new RegExp(`^(?:${Object.values(TYPE_DIRS).join("|")})/${SLUG}\\.md$`);

/**
 * The absolute path for a page the model proposed, or the reason it is refused. Only
 * `<type folder>/<slug>.md` passes, so `..`, absolute paths, dot-folders (`.git`, `.obsidian`,
 * `.pi-wiki`), the reserved `index.md` and `log.md`, and anything outside the wiki fail by shape;
 * the realpath check catches a symlinked folder pointing out of it.
 */
export function pagePath(w: Wiki, rel: string): { abs: string } | { error: string } {
	if (!PAGE_PATH.test(rel) || /\/(index|log)\.md$/.test(rel))
		return { error: `path must be <${Object.values(TYPE_DIRS).join("|")}>/<kebab-case-slug>.md` };
	const abs = join(w.dir, rel);
	const real = nearestReal(dirname(abs));
	if (!inside(realpathSync(w.dir), real)) return { error: "path resolves outside the wiki" };
	return { abs };
}

function nearestReal(p: string): string {
	for (let d = p; ; d = dirname(d)) if (existsSync(d)) return realpathSync(d);
}

export const META = ".pi-wiki";
export const metaPath = (w: Wiki, file: string) => join(w.dir, META, file);

export interface State {
	version: 1;
	/** Ingested sessions, so a session is never applied twice. */
	processed: Record<string, { hash: string; at: string; pages: string[] }>;
	/** An apply that started and did not finish: a retry reuses its timestamp and actions so nothing is logged twice. */
	pending?: {
		session: string;
		hash: string;
		at: string;
		actions: Record<string, "Creation" | "Update">;
	};
}

export const readJson = <T>(path: string, fallback: T): T => {
	try {
		return JSON.parse(readFileSync(path, "utf8")) as T;
	} catch {
		return fallback;
	}
};

export const readState = (w: Wiki): State =>
	readJson<State>(metaPath(w, "state.json"), { version: 1, processed: {} });

export function writeState(w: Wiki, s: State) {
	mkdirSync(join(w.dir, META), { recursive: true });
	writeAtomic(metaPath(w, "state.json"), `${JSON.stringify(s, null, "\t")}\n`);
}

export interface QueueItem {
	id: string;
	/** Session transcript file, for the later ingest step. */
	file?: string;
	cwd: string;
	at: string;
}

/** Adds a session to `<wiki>/.pi-wiki/queue.json` unless it is already there or ingested. */
export function enqueue(w: Wiki, item: QueueItem) {
	if (readState(w).processed[item.id]) return;
	mkdirSync(join(w.dir, META), { recursive: true });
	const path = metaPath(w, "queue.json");
	for (let attempt = 0; ; attempt++) {
		const text = existsSync(path) ? readFileSync(path, "utf8") : null;
		const queue = text ? readJson<QueueItem[]>(path, []) : [];
		if (queue.some((q) => q.id === item.id)) return;
		try {
			writeAtomic(
				path,
				`${JSON.stringify([...queue, item], null, "\t")}\n`,
				text && hashText(text),
			);
			return;
		} catch (e) {
			// Another session changed the queue between our read and write: read again.
			if (attempt >= 3) throw e;
		}
	}
}

/** git can briefly hold index.lock while another process stages; retry instead of failing the apply. */
export async function commitWiki(w: Wiki, paths: string[], message: string): Promise<boolean> {
	if (!(await isRepoRoot(w.vault))) return false;
	const rel = paths.map((p) => posix.join(w.name, p));
	for (let attempt = 0; ; attempt++) {
		try {
			return await commitPaths(w.vault, rel, message);
		} catch (e) {
			if (attempt >= 5 || !/index\.lock/.test((e as Error).message)) throw e;
			await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
		}
	}
}
