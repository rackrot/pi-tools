import { join } from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { git } from "@rackrot/pi-core/git";
import {
	createEmbedder,
	createReranker,
	type Embedder,
	type Reranker,
} from "@rackrot/pi-core/retrieval";
import { loadConfig, type ResearchConfig } from "./config.ts";
import { ResearchDb, type Scope } from "./db.ts";
import { createRegistry, type Registry } from "./registry.ts";
import { researchText } from "./search.ts";

/** The ONNX runtime is this package's dependency, not pi-core's; it is imported on first use. */
const loadTransformers = () => import("@huggingface/transformers");
const BATCH = 16;

export const dbPath = () => join(getAgentDir(), "rackrot", "research.sqlite");

/** The git top level of `cwd`, else `cwd`, so every directory of a repository shares its research. */
export async function projectRoot(cwd: string): Promise<string> {
	try {
		return (await git(cwd, ["rev-parse", "--show-toplevel"])).trim() || cwd;
	} catch {
		return cwd;
	}
}

/** What the tools, the command and the extension hooks share: one database and one set of models per process. */
export function createRuntime() {
	let db: ResearchDb | undefined;
	let providers: { key: string; embedder?: Embedder; reranker?: Reranker } | undefined;
	let embedding: Promise<void> | undefined;
	let embedFailed = false;

	const getDb = () => {
		db ??= new ResearchDb(dbPath());
		return db;
	};
	const models = (cfg: ResearchConfig) => {
		const key = JSON.stringify([cfg.embedding, cfg.reranker]);
		if (providers?.key !== key) {
			providers = {
				key,
				embedder: createEmbedder(cfg.embedding, loadTransformers),
				reranker: createReranker(cfg.reranker, loadTransformers),
			};
			embedFailed = false;
		}
		return providers;
	};

	return {
		db: getDb,
		config: (cwd: string) => loadConfig(cwd),
		models: (cwd: string) => models(loadConfig(cwd)),
		registry: (cwd: string): Registry =>
			createRegistry({ email: loadConfig(cwd).email, githubToken: process.env.GITHUB_TOKEN }),
		scope: async (cwd: string): Promise<Scope> => ({ projectRoot: await projectRoot(cwd) }),

		/** Embeds new or changed entries in the background; search uses BM25 alone for those until done. */
		backfill(cwd: string, scope: Scope) {
			const embedder = models(loadConfig(cwd)).embedder;
			if (!embedder || embedding || embedFailed) return;
			embedding = (async () => {
				try {
					for (;;) {
						const batch = getDb().pendingEmbeddings(scope, embedder.id).slice(0, BATCH);
						if (!batch.length) return;
						const vectors = await embedder.embed(batch.map(researchText));
						for (const [i, e] of batch.entries())
							getDb().setEmbedding(e.id, embedder.id, vectors[i]);
					}
				} catch {
					embedFailed = true;
				} finally {
					embedding = undefined;
				}
			})();
		},

		close() {
			db?.close();
			db = undefined;
			providers = undefined;
		},
	};
}
export type Runtime = ReturnType<typeof createRuntime>;
