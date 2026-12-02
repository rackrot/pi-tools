import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { formatCheck, runCheck } from "./check.ts";
import { CONFIDENCE, parseEntry, SCOPES } from "./entry.ts";
import { daysAgo, entryHeader, staleLine, staleOf, UNTRUSTED } from "./format.ts";
import type { Runtime } from "./runtime.ts";
import { searchResearch } from "./search.ts";
import { KINDS, normalizeSubject } from "./subject.ts";

const text = (t: string, details: object = {}) => ({
	content: [{ type: "text" as const, text: t }],
	details,
});

const MAX_ENTRIES = 10;

export function registerResearchTools(pi: ExtensionAPI, rt: Runtime) {
	pi.registerTool({
		name: "research_search",
		label: "Research Search",
		description:
			'Search research recorded in earlier sessions (packages, frameworks, practices, topics). Returns summaries with a fresh/STALE flag and the date and version researched. Pass `versions` (subject to the version you are on, e.g. {"npm:zod": "4.1.0"}) so a version change is flagged. A STALE entry may be out of date: redo the research and record it again.',
		promptSnippet: "Search research recorded in earlier sessions",
		promptGuidelines: [
			"Before researching a package, framework, best practice or topic on the web, call research_search first; reuse fresh entries and redo stale ones.",
		],
		parameters: Type.Object({
			query: Type.String({ description: "What you want to know, in a few words" }),
			kind: Type.Optional(Type.Union(KINDS.map((k) => Type.Literal(k)))),
			scope: Type.Optional(
				Type.Union([Type.Literal("global"), Type.Literal("project"), Type.Literal("all")], {
					description: "global, project (this repository) or all (default)",
				}),
			),
			versions: Type.Optional(
				Type.Record(Type.String(), Type.String(), {
					description: "Versions you are on, keyed by subject",
				}),
			),
			limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 10 })),
		}),
		async execute(_id, params, _signal, _update, ctx) {
			const scope = await rt.scope(ctx.cwd);
			const { embedder, reranker } = rt.models(ctx.cwd);
			rt.backfill(ctx.cwd, scope);
			const now = new Date();
			const r = await searchResearch({ db: rt.db(), embedder, reranker }, scope, params.query, {
				limit: params.limit ?? 5,
				kind: params.kind,
				versions: params.versions,
				now,
			});
			const hits = r.hits.filter(
				(h) => !params.scope || params.scope === "all" || h.scope === params.scope,
			);
			const details = {
				hits: hits.map((h) => ({
					id: h.id,
					subject: h.subject,
					stale: h.staleness.stale,
					reasons: h.staleness.reasons,
				})),
				errors: r.errors,
			};
			if (!hits.length)
				return text(
					"No recorded research matches. Research it, then record it with research_record.",
					details,
				);
			const blocks = hits.map((h) =>
				[
					entryHeader(h, now),
					staleLine(h.staleness),
					h.title,
					h.summary,
					`${h.sources.length} source${h.sources.length === 1 ? "" : "s"}; full findings: research_get {"id": ${h.id}}${h.shadows ? "; shadows a global entry" : ""}`,
				].join("\n"),
			);
			const degraded = r.errors.length
				? `\n\nSearch degraded (${r.errors.join("; ")}); results are keyword-only.`
				: "";
			return text(`${UNTRUSTED}\n\n${blocks.join("\n\n")}${degraded}`, details);
		},
	});

	pi.registerTool({
		name: "research_get",
		label: "Research Get",
		description:
			"Read one recorded research entry in full (findings and sources), by id from research_search or by subject, e.g. npm:zod.",
		parameters: Type.Object({
			id: Type.Optional(Type.Integer()),
			subject: Type.Optional(
				Type.String({ description: "Prefixed subject, e.g. npm:zod or topic:error-handling" }),
			),
		}),
		async execute(_id, params, _signal, _update, ctx) {
			const scope = await rt.scope(ctx.cwd);
			const db = rt.db();
			const e =
				params.id !== undefined
					? db.get(params.id)
					: params.subject
						? db.bySubject(scope, normalizeSubject(params.subject))
						: (() => {
								throw new Error("give an id or a subject");
							})();
			if (!e || (e.scope === "project" && e.projectRoot !== scope.projectRoot))
				throw new Error("no such research entry");
			const now = new Date();
			const st = staleOf(e, now);
			return text(
				[
					UNTRUSTED,
					entryHeader(e, now),
					staleLine(st),
					e.title,
					e.question && `Question: ${e.question}`,
					`Summary: ${e.summary}`,
					`Findings:\n${e.findings}`,
					`Sources:\n${e.sources.map((s) => `- ${s.title ? `${s.title}: ` : ""}${s.url} (accessed ${s.accessedAt.slice(0, 10)})`).join("\n")}`,
					e.tags.length && `Tags: ${e.tags.join(", ")}`,
				]
					.filter(Boolean)
					.join("\n\n"),
				{ id: e.id, subject: e.subject, stale: st.stale, reasons: st.reasons },
			);
		},
	});

	pi.registerTool({
		name: "research_record",
		label: "Research Record",
		description: `Save research so it need not be repeated: one entry per subject (a package, framework, practice or topic). Subjects are prefixed: npm:zod, pypi:requests, crates:serde, go:<module>, nuget:<id>, gh:owner/repo for packages and frameworks (kind package or framework; version required, or "unversioned"), topic:<slug> for the rest. Recording a subject again replaces its entry. Sources are required. The date is set for you. summary is at most 400 characters; findings at most 8000 (facts only: not API signatures, which docs cover). Up to ${MAX_ENTRIES} entries per call.`,
		promptSnippet: "Record research findings for later sessions",
		promptGuidelines: [
			"After research worth keeping, call research_record with one entry per subject, with sources and the version researched.",
		],
		parameters: Type.Object({
			entries: Type.Array(
				Type.Object({
					kind: Type.Union(KINDS.map((k) => Type.Literal(k))),
					subject: Type.String(),
					title: Type.String(),
					summary: Type.String({ description: "At most 400 characters; what a search shows" }),
					findings: Type.String({ description: "Markdown, at most 8000 characters" }),
					question: Type.Optional(Type.String({ description: "What was being researched" })),
					sources: Type.Array(
						Type.Object({ url: Type.String(), title: Type.Optional(Type.String()) }),
						{ minItems: 1 },
					),
					version: Type.Optional(
						Type.String({
							description:
								"Version researched (required for package and framework), or unversioned",
						}),
					),
					tags: Type.Optional(Type.Array(Type.String())),
					confidence: Type.Optional(Type.Union(CONFIDENCE.map((c) => Type.Literal(c)))),
					ttlDays: Type.Optional(
						Type.Integer({
							minimum: 1,
							maximum: 3650,
							description: "Days until it counts as stale; defaults by kind",
						}),
					),
					scope: Type.Optional(
						Type.Union(
							SCOPES.map((s) => Type.Literal(s)),
							{ description: "global (default) or project for this repository's own decisions" },
						),
					),
				}),
				{ minItems: 1, maxItems: MAX_ENTRIES },
			),
		}),
		async execute(_id, params, _signal, _update, ctx) {
			const now = new Date();
			const parsed: ReturnType<typeof parseEntry>[] = [];
			const problems: string[] = [];
			for (const [i, raw] of params.entries.entries()) {
				try {
					parsed.push(parseEntry(raw, now));
				} catch (e) {
					problems.push(
						`entry ${i + 1} (${(raw as { subject?: string }).subject ?? "?"}): ${(e as Error).message}`,
					);
				}
			}
			// Nothing is stored unless every entry is valid, so a retry cannot half-duplicate.
			if (problems.length) throw new Error(`nothing recorded.\n${problems.join("\n")}`);
			const scope = await rt.scope(ctx.cwd);
			const lines = parsed.map((e) => {
				const r = rt.db().upsert(e, scope.projectRoot);
				if (r.created) return `created #${r.id} ${e.subject}${e.version ? ` (${e.version})` : ""}`;
				const p = r.previous;
				return `updated #${r.id} ${e.subject}${e.version ? ` (${e.version})` : ""}; replaced the entry researched ${p?.researchedAt.slice(0, 10)} (${p?.version ?? "no version"}, ${p ? daysAgo(p.researchedAt, now) : 0}d ago)`;
			});
			rt.backfill(ctx.cwd, scope);
			return text(lines.join("\n"), { ids: lines.length });
		},
	});

	pi.registerTool({
		name: "research_check",
		label: "Research Check",
		description:
			"Look up the latest registry version of every recorded package and framework and report which entries are behind. Makes network requests, no model call. A scheduled `pi-research check` does the same.",
		parameters: Type.Object({}),
		async execute(_id, _params, _signal, _update, ctx) {
			const scope = await rt.scope(ctx.cwd);
			return text(formatCheck(await runCheck(rt.db(), rt.registry(ctx.cwd), scope)));
		},
	});
}
