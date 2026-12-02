import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { parseNote } from "@rackrot/pi-core/frontmatter";
import { isReservedName } from "@rackrot/pi-core/fs";
import { normalizeOkf, okfErrors } from "@rackrot/pi-core/okf";
import { resolveLink, stripCode } from "./links.ts";

export interface Finding {
	severity: "error" | "warn" | "info";
	rule: string;
	/** Wiki-relative path. */
	path: string;
	message: string;
}

/** Page length past which a page is a split candidate (the apply cap is 800). */
const SPLIT_LINES = 200;
const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const SKIP_DIRS = /^\./;

/** Every `.md` under the wiki (index.md and log.md included), skipping dot-folders. */
function walkAll(root: string, dir = ""): string[] {
	const out: string[] = [];
	for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
		const rel = dir ? `${dir}/${e.name}` : e.name;
		if (e.isDirectory()) {
			if (!SKIP_DIRS.test(e.name) && e.name !== "node_modules") out.push(...walkAll(root, rel));
		} else if (e.isFile() && e.name.endsWith(".md")) out.push(rel);
	}
	return out;
}

/** `resolveLink` for fields that must hold a wiki path (superseded_by, index entries). */
const resolve = (from: string, target: string) =>
	resolveLink(from, target) ?? { error: "is not a wiki path", kind: "bad" as const };

function staleState(v: unknown, now: Date): "stale" | "ok" {
	if (v === undefined || v === null) return "ok";
	const t = v instanceof Date ? v.getTime() : typeof v === "string" ? Date.parse(v) : Number.NaN;
	// A malformed value is stale (OKF 5.5).
	return Number.isNaN(t) || t <= now.getTime() ? "stale" : "ok";
}

const isObj = (v: unknown): v is Record<string, unknown> =>
	!!v && typeof v === "object" && !Array.isArray(v);

/**
 * Checks a wiki folder against the OKF rules the wiki relies on. Code only, no model. Findings are
 * ordered by severity, then path, then rule.
 */
export function lintWiki(wikiRoot: string, now = new Date()): { findings: Finding[] } {
	const findings: Finding[] = [];
	const add = (severity: Finding["severity"], rule: string, path: string, message: string) =>
		findings.push({ severity, rule, path, message });

	interface Page {
		rel: string;
		fm: Record<string, unknown>;
		body: string;
		links: Set<string>;
	}
	const pages = new Map<string, Page>();
	const reserved: { rel: string; body: string }[] = [];
	const all = walkAll(wikiRoot);
	const exists = (rel: string) => existsSync(join(wikiRoot, rel));

	/** Body checks shared by concepts and reserved files; returns the resolved link targets. */
	const checkBody = (rel: string, body: string): Set<string> => {
		const links = new Set<string>();
		const text = stripCode(body);
		if (/\[\[/.test(text))
			add("error", "wikilink", rel, "body uses a wikilink; use relative Markdown links");
		for (const m of text.matchAll(/(?<!!)\[(?:[^\]\\]|\\.)*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
			const target = m[1];
			const r = resolveLink(rel, target);
			if (!r) continue;
			if ("error" in r)
				add("error", r.kind === "absolute" ? "absolute-link" : "broken-link", rel, r.error);
			else if (!exists(r.rel)) add("error", "broken-link", rel, `link ${target} does not resolve`);
			else links.add(r.rel);
		}
		return links;
	};

	for (const rel of all) {
		const text = readFileSync(join(wikiRoot, rel), "utf8");
		const { fm, fmText, body } = parseNote(text);
		const base = posix.basename(rel, ".md");
		const hasFence = /^---\r?\n[\s\S]*?\r?\n---/.test(text);
		if (hasFence && !fmText) {
			add("error", "frontmatter", rel, "frontmatter does not parse as a YAML mapping");
			continue;
		}
		if (isReservedName(base)) {
			reserved.push({ rel, body });
			const root = rel === "index.md";
			if (hasFence && !root)
				add("error", "reserved-frontmatter", rel, `${base}.md must not carry frontmatter`);
			else if (root && "type" in fm)
				add(
					"error",
					"reserved-frontmatter",
					rel,
					"root index.md must not carry concept frontmatter (type)",
				);
			continue;
		}
		if (!hasFence) continue; // Not a concept (OKF 3.2), e.g. log-<year>.md.
		if (typeof fm.type !== "string" || !fm.type.trim()) {
			add("error", "missing-type", rel, "frontmatter has no type");
			continue;
		}
		pages.set(rel, { rel, fm, body, links: new Set() });
	}

	for (const p of pages.values()) {
		const { rel, fm, body } = p;
		p.links = checkBody(rel, body);

		// Sources and footnotes.
		const ids = new Set<string>();
		const sources = Array.isArray(fm.sources) ? fm.sources : [];
		for (const s of sources) if (isObj(s) && typeof s.id === "string") ids.add(s.id);
		// OKF 4.1/5: the schema in pi-core, applied the way a consumer reads (11.2).
		const okf = normalizeOkf(fm);
		for (const w of okf.warnings)
			if (w.startsWith("sources")) add("error", "source-resource", rel, w);
			else add("warn", "okf-schema", rel, w);
		for (const e of okfErrors(okf.fm))
			if (!e.startsWith("/stale_after")) add("warn", "okf-schema", rel, e); // `stale` reports that one
		const text = stripCode(body);
		const defined = new Set([...text.matchAll(/^\[\^([^\]]+)\]:/gm)].map((m) => m[1]));
		const missing = new Set<string>();
		for (const m of text.matchAll(/\[\^([^\]]+)\](?!:)/g))
			if (!ids.has(m[1]) && !defined.has(m[1])) missing.add(m[1]);
		for (const id of missing)
			add("error", "footnote-source", rel, `footnote [^${id}] has no matching sources[].id`);

		// Supersession.
		if (typeof fm.superseded_by === "string") {
			const r = resolve(rel, fm.superseded_by);
			if ("error" in r || !exists(r.rel))
				add(
					"error",
					"broken-superseded-by",
					rel,
					`superseded_by ${fm.superseded_by} does not resolve`,
				);
			else if (pages.get(r.rel)?.fm.status === "deprecated")
				add(
					"warn",
					"deprecated-chain",
					rel,
					`superseded_by ${fm.superseded_by} is itself deprecated`,
				);
		}

		// Quality.
		if (staleState(fm.stale_after, now) === "stale" && fm.stale_after != null)
			add("warn", "stale", rel, `stale_after ${String(fm.stale_after)} has passed or is malformed`);
		const lines = body.split("\n").length;
		if (lines > SPLIT_LINES)
			add("warn", "long-page", rel, `${lines} lines; consider splitting (over ${SPLIT_LINES})`);
		if (fm.confidence === "low") add("warn", "low-confidence", rel, "confidence is low");
		if (sources.length === 1 && fm.confidence === undefined)
			add("warn", "single-source", rel, "cites one source and states no confidence");
		for (const t of Array.isArray(fm.tags) ? fm.tags : [])
			if (typeof t !== "string" || !KEBAB.test(t))
				add("warn", "tag-format", rel, `tag ${JSON.stringify(t)} is not kebab-case`);
		if (fm.verified === undefined || fm.verified === null)
			add("info", "unverified", rel, "no human verification");
	}

	// Inbound links between concept pages.
	const inbound = new Map<string, string[]>();
	for (const p of pages.values())
		for (const t of p.links)
			if (t !== p.rel && pages.has(t)) inbound.set(t, [...(inbound.get(t) ?? []), p.rel]);
	for (const p of pages.values()) {
		const from = inbound.get(p.rel) ?? [];
		if (!from.length) add("warn", "orphan", p.rel, "no other concept page links here");
		if (p.fm.status === "deprecated") {
			const live = from.filter((f) => pages.get(f)?.fm.status !== "deprecated");
			if (live.length)
				add(
					"warn",
					"deprecated-linked",
					p.rel,
					`deprecated but still linked from ${live.join(", ")}`,
				);
		}
	}

	// Reserved files.
	for (const { rel, body } of reserved) {
		checkBody(rel, body);
		if (posix.basename(rel) === "log.md") {
			const dates = [...body.matchAll(/^##[ \t]+(.*?)[ \t]*$/gm)].map((m) => m[1]);
			for (const d of dates)
				if (!ISO_DATE.test(d) || Number.isNaN(Date.parse(d)))
					add("error", "log-heading", rel, `heading "${d}" is not an ISO date`);
			const ok = dates.filter((d) => ISO_DATE.test(d));
			if (ok.some((d, i) => i > 0 && d > ok[i - 1]))
				add("error", "log-order", rel, "headings are not newest first");
		}
	}
	const dirs = new Set([...pages.keys()].map((r) => posix.dirname(r)));
	for (const dir of dirs) {
		const index = posix.join(dir, "index.md");
		const r = reserved.find((x) => x.rel === index);
		const listed = new Set<string>();
		if (r)
			for (const m of stripCode(r.body).matchAll(
				/(?<!!)\[(?:[^\]\\]|\\.)*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,
			)) {
				const t = resolve(index, m[1]);
				if ("rel" in t) listed.add(t.rel);
			}
		for (const rel of pages.keys())
			if (posix.dirname(rel) === dir && !listed.has(rel))
				add(
					"error",
					"index-incomplete",
					index,
					r ? `does not list ${rel}` : `missing; ${rel} is not indexed`,
				);
	}

	const order = { error: 0, warn: 1, info: 2 };
	findings.sort(
		(a, b) =>
			order[a.severity] - order[b.severity] ||
			a.path.localeCompare(b.path) ||
			a.rule.localeCompare(b.rule) ||
			a.message.localeCompare(b.message),
	);
	return { findings };
}
