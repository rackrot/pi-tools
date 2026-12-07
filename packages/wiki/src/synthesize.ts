import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { hashText, parseNote } from "@rackrot/pi-core/frontmatter";
import {
	acquireLease,
	type DrainOptions,
	type DrainReport,
	drainQueue,
	releaseLease,
} from "./drain.ts";
import {
	type IngestDeps,
	type IngestResult,
	knownSessions,
	proposeAndApply,
	wikiContext,
} from "./ingest.ts";
import { readState, TYPE_DIRS, type Wiki } from "./wiki.ts";

/** Newest source pages shown to the model, in characters; older ones reach it through topic bodies. */
const SOURCE_BODIES_CHARS = 40_000;
/** Fewer source pages than this cannot show a subject recurring. */
const MIN_SOURCES = 2;

export const SYNTHESIS_SYSTEM = [
	"You maintain a human-readable wiki built from coding-agent sessions. Each session already has a `source` page. You get the existing pages, the bodies of the newest source pages and of the existing topic and entity pages. Reply with the topic and entity page changes that connect what the sources say.",
	"",
	"- Create a `topic` (topics/<slug>.md) or `entity` (entities/<slug>.md) page for a subject that recurs in 2 or more source pages, or update an existing one with what newer sources add. A topic is a concept, decision area or convention; an entity is a named thing such as a package, service or tool.",
	"- To change an existing page, return its path with the FULL new body: keep everything still true and add a dated entry (`## YYYY-MM-DD`); never one page per event. Only pages whose body is shown can be updated. Use `supersedes` only for an existing page this one replaces.",
	"- Do not write or change `source` pages or anything under sources/. Link to them with relative Markdown links (e.g. `../sources/<slug>.md`).",
	"- Write what the sources established: choices and why, reversed decisions, rules, measured results, root causes. Do not speculate or restate status updates. If nothing recurs and nothing needs updating, reply with an empty pages list.",
	"- Paths: kebab-case slugs, `.md`. Links between pages are relative Markdown links only, and every link must resolve to an existing or proposed page. No wikilinks, callouts, embeds or block references.",
	"- Each page lists `sources` ({id, resource, title?}). The footnote labels in the body ([^id]) must equal source ids. Cite the sessions a claim comes from as `session:<id>` (the ids shown on the source pages, no entry range).",
	"- confidence is high, medium or low. tags are kebab-case. title and description are one line each.",
	"- Never invent facts. Never include secrets.",
	"",
	'Reply with JSON only, no code fence: {"pages":[{"path","type","title","description","tags","body","sources","confidence","supersedes"?}]}',
].join("\n");

interface SourcePage {
	rel: string;
	text: string;
	updated: string;
	session: string;
}

function sourcePages(w: Wiki): SourcePage[] {
	const dir = join(w.dir, TYPE_DIRS.source);
	if (!existsSync(dir)) return [];
	return readdirSync(dir)
		.filter((f) => f.endsWith(".md") && f !== "index.md")
		.map((f) => {
			const rel = `${TYPE_DIRS.source}/${f}`;
			const text = readFileSync(join(w.dir, rel), "utf8");
			const { fm } = parseNote(text);
			return {
				rel,
				text,
				updated: String(fm.updated ?? ""),
				session: String(fm["x-pi-wiki-session"] ?? ""),
			};
		})
		.sort((a, b) => b.updated.localeCompare(a.updated) || a.rel.localeCompare(b.rel));
}

/** Names this pass: the same source pages give the same key, so an unchanged wiki is not synthesized twice. */
function synthesisKey(sources: SourcePage[]) {
	const all = sources.map((s) => `${s.rel}:${hashText(s.text)}`).sort();
	return `synthesis-${hashText(all.join("\n")).slice(0, 8)}`;
}

/** Whether a pass would run now: enough source pages, and none like this set has been synthesized. */
export function synthesisPending(w: Wiki): boolean {
	const sources = sourcePages(w);
	return sources.length >= MIN_SOURCES && !readState(w).processed[synthesisKey(sources)];
}

/**
 * One model call that promotes subjects recurring across source pages into topic and entity
 * pages, applied like an ingest (`applyProposal`, keyed `synthesis-<hash8>`). Runs under the drain
 * lease; does nothing when the source pages are unchanged since the last pass.
 */
export async function synthesizeWiki(w: Wiki, deps: IngestDeps): Promise<{ lines: string[] }> {
	const sources = sourcePages(w);
	if (sources.length < MIN_SOURCES) return { lines: ["synthesis: fewer than 2 source pages"] };
	const key = synthesisKey(sources);
	if (readState(w).processed[key])
		return { lines: ["synthesis: sources unchanged since last pass"] };
	const holder = `${process.pid}:${randomUUID()}`;
	if (!acquireLease(w, holder)) return { lines: ["synthesis: another drain holds the lease"] };
	try {
		const bodies: string[] = [];
		let used = 0;
		for (const s of sources) {
			const body = `### ${s.rel} (session: ${s.session})\n${parseNote(s.text).body.trim()}`;
			if (used + body.length > SOURCE_BODIES_CHARS) break;
			used += body.length;
			bodies.push(body);
		}
		const prompt = [
			wikiContext(w),
			"",
			`Bodies of the newest source pages (${bodies.length} of ${sources.length}):`,
			bodies.join("\n\n"),
		].join("\n");
		let r: IngestResult;
		try {
			r = await proposeAndApply(w, deps, SYNTHESIS_SYSTEM, prompt, {
				sessionId: key,
				entryCount: 0,
				knownSessions: knownSessions(w),
				model: deps.modelName,
				now: deps.now,
				commit: deps.commit,
			});
		} catch (e) {
			return { lines: [`synthesis: model error: ${(e as Error).message}`] };
		}
		return {
			lines: [
				r.status === "applied"
					? `synthesis: wrote ${r.pages.length} page(s)`
					: r.status === "failed"
						? `synthesis failed: ${r.reasons.join("; ")}`
						: `synthesis ${r.status}: ${r.reason}`,
			],
		};
	} finally {
		releaseLease(w, holder);
	}
}

/** Ingests the queue, then synthesizes once the whole queue ran; `--dry-run` only reports whether a pass is pending. */
export async function drainAndSynthesize(
	w: Wiki,
	deps: IngestDeps,
	opts: DrainOptions = {},
): Promise<DrainReport> {
	const r = await drainQueue(w, deps, opts);
	const more = opts.dryRun
		? [synthesisPending(w) ? "synthesis: would run" : "synthesis: nothing to do"]
		: r.stopped
			? ["synthesis: skipped, the drain did not finish"]
			: (await synthesizeWiki(w, deps)).lines;
	return { ...r, lines: [...r.lines, ...more] };
}
