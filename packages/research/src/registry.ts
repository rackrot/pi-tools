import { readFileSync } from "node:fs";
import { EcosystemsClient, parsePurl } from "@ecosyste-ms/ecosystems-ts";
import { clean } from "./entry.ts";
import { normalizeSubject, REGISTRY_PREFIXES } from "./subject.ts";

const NPM = "https://registry.npmjs.org";
const CRATES = "https://crates.io";
const NUGET = "https://azuresearch-usnc.nuget.org";
const GITHUB = "https://api.github.com";
const AWESOME = "https://awesome.ecosyste.ms";
const ECOSYSTEMS = ["packages", "repos", "advisories", "commits", "issues"].map(
	(s) => `https://${s}.ecosyste.ms`,
);
/** Every host a request may go to. Subjects and parameters come from the agent, so nothing else is reachable. */
const ALLOWED = new Set([NPM, CRATES, NUGET, GITHUB, AWESOME, ...ECOSYSTEMS]);
const TIMEOUT_MS = 15_000;
const MAX_BYTES = 5_000_000;
const REDIRECTS = 3;
export const MAX_SUBJECTS = 20;
export const MAX_RESULTS = 10;
const DESCRIPTION_CHARS = 200;

const version = (() => {
	try {
		return (
			JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
				version: string;
			}
		).version;
	} catch {
		return "0";
	}
})();
const userAgent = `pi-research/${version} (+https://github.com/rackrot/pi-tools)`;

/**
 * `fetch` that refuses hosts outside the allowlist and follows GET redirects itself, so a redirect
 * cannot leave it either. Each request has a timeout.
 */
export function guardedFetch(base: typeof fetch = fetch): typeof fetch {
	return async (input, init) => {
		let req = new Request(input, init);
		const signal = AbortSignal.any([req.signal, AbortSignal.timeout(TIMEOUT_MS)]);
		for (let hop = 0; ; hop++) {
			const origin = new URL(req.url).origin;
			if (!ALLOWED.has(origin)) throw new Error(`request to ${origin} is not allowed`);
			const res = await base(req, { redirect: "manual", signal });
			const to = res.headers.get("location");
			if (
				res.status < 300 ||
				res.status >= 400 ||
				!to ||
				(req.method !== "GET" && req.method !== "HEAD")
			)
				return res;
			if (hop === REDIRECTS) throw new Error(`too many redirects from ${req.url}`);
			req = new Request(new URL(to, req.url), req);
		}
	};
}

export interface RegistryItem {
	/** Ready for `research_record` and `registry_info`. */
	subject: string;
	name: string;
	version?: string;
	description?: string;
	license?: string;
	/** Counts are not comparable across registries; the window says what was counted. */
	downloads?: { value: number; window: "weekly" | "monthly" | "90d" | "total" };
	dependentRepos?: number;
	lastPublish?: string;
	deprecated?: string;
	archived?: boolean;
	repo?: string;
	stars?: number;
	forks?: number;
	openIssues?: number;
	pushedAt?: string;
	/** Awesome lists the project is in. */
	lists?: string[];
	scorecard?: { score: number; date?: string };
	/** Past-year activity from ecosyste.ms. */
	activity?: {
		commits?: number;
		committers?: number;
		issues?: number;
		issuesClosed?: number;
		pullRequestsMerged?: number;
	};
	/** When ecosyste.ms last synced the data, which can lag the registry. */
	dataSyncedAt?: string;
}

export interface InfoResult {
	items: RegistryItem[];
	errors: { subject: string; error: string }[];
}
export type LatestResult = { version: string } | { error: string };

export interface SearchQuery {
	ecosystem: string;
	/** Free text (npm, crates, nuget, gh). */
	query?: string;
	/** A GitHub repository topic (gh), or the topic of the awesome lists to browse (awesome). */
	topic?: string;
	/** A repository topic tag to filter an awesome list's projects by; one tag, not free text. */
	keyword?: string;
	language?: string;
	sort?: "stars" | "updated";
	limit?: number;
}

type Client = Pick<
	EcosystemsClient,
	"bulkLookup" | "getRepository" | "getCommitsSummary" | "getIssuesSummary"
>;

export interface RegistryOptions {
	/** Sent to ecosyste.ms hosts only, in the User-Agent, for its higher rate limit. */
	email?: string;
	/** Sent to api.github.com only. */
	githubToken?: string;
	fetch?: typeof fetch;
	client?: Client;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj =>
	v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {};
const str = (v: unknown) => (typeof v === "string" && v ? clean(v) : undefined);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const short = (v: unknown) => {
	const s = str(v);
	return s && s.length > DESCRIPTION_CHARS ? `${s.slice(0, DESCRIPTION_CHARS - 1)}…` : s;
};
const date = (v: unknown) => str(v)?.slice(0, 10);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const positive = (v: unknown) => {
	const n = num(v);
	return n && n > 0 ? n : undefined;
};

/** The purl of a registry subject; the name is checked by `normalizeSubject` already. */
function purlOf(subject: string): string {
	const [prefix, ...rest] = subject.split(":");
	const name = rest.join(":");
	const type = { npm: "npm", pypi: "pypi", crates: "cargo", nuget: "nuget", go: "golang" }[prefix];
	return `pkg:${type}/${name.split("/").map(encodeURIComponent).join("/")}`;
}

/** The subject a purl returned by ecosyste.ms stands for, or undefined for an ecosystem we don't map. */
function subjectOf(purl: string): string | undefined {
	try {
		const p = parsePurl(purl);
		const name = p.namespace ? `${p.namespace}/${p.name}` : p.name;
		const prefix = { npm: "npm", pypi: "pypi", cargo: "crates", nuget: "nuget", golang: "go" }[
			p.type
		];
		return prefix && normalizeSubject(`${prefix}:${name}`);
	} catch {}
}

const isGh = (subject: string) => subject.startsWith("gh:");
const ghUrl = (subject: string) => `https://github.com/${subject.slice(3)}`;

export function createRegistry(o: RegistryOptions = {}) {
	const doFetch = guardedFetch(o.fetch);
	const client: Client =
		o.client ??
		new EcosystemsClient({ userAgent, from: o.email, fetch: doFetch, timeoutMs: TIMEOUT_MS });
	/** UA with the email on ecosyste.ms hosts; a plain one everywhere else. */
	const ua = (url: string) =>
		new URL(url).hostname.endsWith(".ecosyste.ms") && o.email
			? `${userAgent} (mailto:${o.email})`
			: userAgent;

	async function getJson(url: string): Promise<unknown> {
		const origin = new URL(url).origin;
		const headers: Record<string, string> = { "user-agent": ua(url), accept: "application/json" };
		if (origin === GITHUB && o.githubToken) headers.authorization = `Bearer ${o.githubToken}`;
		const res = await doFetch(url, { headers });
		if (!res.ok) {
			if (origin === GITHUB && (res.status === 403 || res.status === 429)) {
				const reset = Number(res.headers.get("x-ratelimit-reset"));
				throw new Error(
					`GitHub rate limit reached${reset ? `; resets at ${new Date(reset * 1000).toISOString()}` : ""}.${o.githubToken ? "" : " Set GITHUB_TOKEN for a higher limit."}`,
				);
			}
			throw new Error(`${new URL(url).host}: HTTP ${res.status}`);
		}
		const body = await res.text();
		if (body.length > MAX_BYTES) throw new Error(`${new URL(url).host}: response too large`);
		return JSON.parse(body);
	}

	const fromPackage = (subject: string, p: Obj): RegistryItem => ({
		subject,
		name: str(p.name) ?? subject,
		version: str(p.latest_release_number),
		description: short(p.description),
		license: str(p.licenses),
		lastPublish: date(p.latest_release_published_at),
		dependentRepos: positive(p.dependent_repos_count),
		deprecated: str(p.status),
		repo: str(p.repository_url),
		dataSyncedAt: date(p.last_synced_at),
	});

	/** The latest stable version straight from npm, crates.io or nuget, which the ecosyste.ms mirror can lag. */
	async function directLatest(subject: string): Promise<string> {
		const [prefix, ...rest] = subject.split(":");
		const name = rest.join(":");
		let v: string | undefined;
		if (prefix === "npm")
			v = str(obj(await getJson(`${NPM}/${name.replace("/", "%2F")}/latest`)).version);
		else if (prefix === "crates")
			v = str(
				obj(obj(await getJson(`${CRATES}/api/v1/crates/${encodeURIComponent(name)}`)).crate)
					.max_stable_version,
			);
		else {
			// The search matches loosely: take only the exact id.
			const url = `${NUGET}/query?q=packageid:${encodeURIComponent(name)}&prerelease=false&take=5`;
			const hit = arr(obj(await getJson(url)).data).find(
				(d) => str(obj(d).id)?.toLowerCase() === name,
			);
			v = str(obj(hit).version);
			if (!hit) throw new Error("HTTP 404");
		}
		if (!v) throw new Error("no stable release");
		return v;
	}

	/** Latest release of a GitHub repository: the newest release, else the newest tag. */
	async function ghLatest(subject: string): Promise<string> {
		const repo = subject.slice(3);
		try {
			const tag = str(obj(await getJson(`${GITHUB}/repos/${repo}/releases/latest`)).tag_name);
			if (tag) return tag;
		} catch (e) {
			if (!/HTTP 404/.test((e as Error).message)) throw e;
		}
		const tag = str(obj(arr(await getJson(`${GITHUB}/repos/${repo}/tags?per_page=1`))[0]).name);
		if (!tag) throw new Error("no releases or tags");
		return tag;
	}

	async function ghInfo(subject: string): Promise<RegistryItem> {
		const url = ghUrl(subject);
		const [repo, commits, issues, latest] = await Promise.all([
			client.getRepository(url),
			client.getCommitsSummary(url).catch(() => null),
			client.getIssuesSummary(url).catch(() => null),
			ghLatest(subject).catch(() => undefined),
		]);
		if (!repo) throw new Error("not found");
		const r = obj(repo);
		const card = obj(obj(r.scorecard).data);
		const c = obj(commits);
		const i = obj(issues);
		return {
			subject,
			name: str(r.full_name) ?? subject.slice(3),
			version: latest,
			description: short(r.description),
			license: str(r.license),
			archived: r.archived === true ? true : undefined,
			repo: url,
			stars: num(r.stargazers_count),
			forks: num(r.forks_count),
			openIssues: num(r.open_issues_count),
			pushedAt: date(r.pushed_at),
			scorecard:
				num(card.score) === undefined
					? undefined
					: { score: card.score as number, date: date(card.date) },
			activity: {
				commits: num(c.past_year_total_commits),
				committers: num(c.past_year_total_committers),
				issues: num(i.past_year_issues_count),
				issuesClosed: num(i.past_year_issues_closed_count),
				pullRequestsMerged: num(i.past_year_merged_pull_requests_count),
			},
			dataSyncedAt: date(r.last_synced_at),
		};
	}

	/** Registry subjects, valid and normalised; the rest are reported as errors. */
	function split(subjects: string[]) {
		const registry: string[] = [];
		const gh: string[] = [];
		const errors: InfoResult["errors"] = [];
		for (const raw of [...new Set(subjects)].slice(0, MAX_SUBJECTS)) {
			try {
				const s = normalizeSubject(raw);
				if (isGh(s)) gh.push(s);
				else if (REGISTRY_PREFIXES.some((p) => s.startsWith(`${p}:`))) registry.push(s);
				else
					throw new Error(
						`"${raw}" is not a registry subject (use ${REGISTRY_PREFIXES.join(":, ")}:)`,
					);
			} catch (e) {
				errors.push({ subject: raw, error: (e as Error).message });
			}
		}
		return { registry, gh, errors };
	}

	async function lookup(registry: string[]) {
		const found = new Map<string, Obj>();
		const failed = new Map<string, string>();
		if (!registry.length) return { found, failed };
		const { results, failures } = await client.bulkLookup(registry.map(purlOf));
		for (const [purl, pkg] of results) {
			const s = subjectOf(purl);
			if (s) found.set(s, obj(pkg));
		}
		const down = new Set(failures.flatMap((f) => f.purls.map((p) => subjectOf(p))));
		for (const s of registry)
			if (!found.has(s)) failed.set(s, down.has(s) ? "ecosyste.ms request failed" : "not found");
		return { found, failed };
	}

	return {
		/** Facts about each subject: latest version, publish date, licence, repo statistics. */
		async info(subjects: string[]): Promise<InfoResult> {
			const { registry, gh, errors } = split(subjects);
			const items: RegistryItem[] = [];
			const { found, failed } = await lookup(registry).catch((e) => ({
				found: new Map<string, Obj>(),
				failed: new Map(registry.map((s) => [s, (e as Error).message] as const)),
			}));
			for (const s of registry) {
				const p = found.get(s);
				if (p) items.push(fromPackage(s, p));
				else errors.push({ subject: s, error: failed.get(s) ?? "not found" });
			}
			await Promise.all(
				gh.map((s) =>
					ghInfo(s).then(
						(i) => items.push(i),
						(e) => errors.push({ subject: s, error: (e as Error).message }),
					),
				),
			);
			return { items, errors };
		},

		/** The latest stable version of each subject, for the check run. `latest_release_number` is the stable channel. */
		async latest(subjects: string[]): Promise<Map<string, LatestResult>> {
			const out = new Map<string, LatestResult>();
			const { registry, gh, errors } = split(subjects);
			for (const e of errors) out.set(e.subject, { error: e.error });
			// Registries first. A 404 means the package does not exist; any other failure falls back to the mirror.
			const mirror: string[] = [];
			await Promise.all(
				registry.map(async (s) => {
					if (!["npm", "crates", "nuget"].includes(s.split(":")[0])) return void mirror.push(s);
					try {
						out.set(s, { version: await directLatest(s) });
					} catch (e) {
						const m = (e as Error).message;
						if (m.endsWith("HTTP 404")) out.set(s, { error: "not found" });
						else mirror.push(s);
					}
				}),
			);
			const { found, failed } = await lookup(mirror).catch((e) => ({
				found: new Map<string, Obj>(),
				failed: new Map(mirror.map((s) => [s, (e as Error).message] as const)),
			}));
			for (const s of mirror) {
				const v = str(found.get(s)?.latest_release_number);
				out.set(s, v ? { version: v } : { error: failed.get(s) ?? "no release listed" });
			}
			for (const s of gh)
				out.set(
					s,
					await ghLatest(s).then(
						(version) => ({ version }),
						(e) => ({ error: (e as Error).message }),
					),
				);
			return out;
		},

		/** Top results from one source. Order is the source's own, not a quality ranking. */
		async search(q: SearchQuery): Promise<RegistryItem[]> {
			const limit = Math.min(Math.max(Math.trunc(q.limit ?? 5), 1), MAX_RESULTS);
			const text = clean(q.query ?? "").slice(0, 200);
			const tag = (v: string | undefined, what: string) => {
				if (v === undefined) return undefined;
				if (!/^[A-Za-z0-9][A-Za-z0-9+#._-]{0,39}$/.test(v))
					throw new Error(`invalid ${what}: ${v}`);
				return v;
			};
			const need = (v: string | undefined, what: string) => {
				if (!v) throw new Error(`${what} is required for ${q.ecosystem}`);
				return v;
			};
			switch (q.ecosystem) {
				case "npm": {
					const r = obj(
						await getJson(
							`${NPM}/-/v1/search?text=${encodeURIComponent(need(text, "query"))}&size=${limit}`,
						),
					);
					return arr(r.objects).flatMap((x) => {
						const o = obj(x);
						const p = obj(o.package);
						const name = str(p.name);
						const subject = name && trySubject(`npm:${name}`);
						if (!subject) return [];
						const d = obj(o.downloads);
						return [
							{
								subject,
								name: subject.slice(4),
								version: str(p.version),
								description: short(p.description),
								license: str(p.license),
								downloads:
									num(d.weekly) === undefined
										? undefined
										: { value: d.weekly as number, window: "weekly" as const },
								dependentRepos: positive(Number(o.dependents)),
								lastPublish: date(p.date) ?? date(o.updated),
								repo: str(obj(p.links).repository),
							},
						];
					});
				}
				case "crates": {
					const r = obj(
						await getJson(
							`${CRATES}/api/v1/crates?q=${encodeURIComponent(need(text, "query"))}&per_page=${limit}&sort=relevance`,
						),
					);
					return arr(r.crates).flatMap((x) => {
						const c = obj(x);
						const name = str(c.name);
						const subject = name && trySubject(`crates:${name}`);
						if (!subject) return [];
						const recent = num(c.recent_downloads);
						return [
							{
								subject,
								name: name as string,
								version: str(c.max_stable_version) ?? str(c.newest_version),
								description: short(c.description),
								downloads:
									recent === undefined ? undefined : { value: recent, window: "90d" as const },
								lastPublish: date(c.updated_at),
								repo: str(c.repository),
							},
						];
					});
				}
				case "nuget": {
					const r = obj(
						await getJson(
							`${NUGET}/query?q=${encodeURIComponent(need(text, "query"))}&take=${limit}&prerelease=false`,
						),
					);
					return arr(r.data).flatMap((x) => {
						const n = obj(x);
						const id = str(n.id);
						const subject = id && trySubject(`nuget:${id}`);
						if (!subject) return [];
						const total = num(n.totalDownloads);
						return [
							{
								subject,
								name: id as string,
								version: str(n.version),
								description: short(n.description),
								downloads:
									total === undefined ? undefined : { value: total, window: "total" as const },
							},
						];
					});
				}
				case "gh": {
					const parts = [
						text,
						q.topic && `topic:${tag(q.topic, "topic")}`,
						q.language && `language:${tag(q.language, "language")}`,
						"archived:false",
					].filter(Boolean);
					if (parts.length === 1) throw new Error("query or topic is required for gh");
					const sort = q.sort === "updated" ? "updated" : "stars";
					const r = obj(
						await getJson(
							`${GITHUB}/search/repositories?q=${encodeURIComponent(parts.join(" "))}&sort=${sort}&order=desc&per_page=${limit}`,
						),
					);
					return arr(r.items).flatMap((x) => {
						const g = obj(x);
						const full = str(g.full_name);
						const subject = full && trySubject(`gh:${full}`);
						if (!subject) return [];
						return [
							{
								subject,
								name: full as string,
								description: short(g.description),
								license: str(obj(g.license).spdx_id),
								archived: g.archived === true ? true : undefined,
								repo: str(g.html_url),
								stars: num(g.stargazers_count),
								forks: num(g.forks_count),
								openIssues: num(g.open_issues_count),
								pushedAt: date(g.pushed_at),
							},
						];
					});
				}
				case "awesome":
					return awesome(need(tag(q.topic, "topic"), "topic"), tag(q.keyword, "keyword"), limit);
				case "pypi":
				case "go":
					throw new Error(
						`${q.ecosystem} has no search API; use web_search, or ecosystem "awesome" with topic "${q.ecosystem === "go" ? "go" : "python"}"`,
					);
				default:
					throw new Error(
						`unknown ecosystem "${q.ecosystem}"; use npm, crates, nuget, gh or awesome`,
					);
			}
		},
	};

	/** Projects from the largest awesome lists for a topic, merged and sorted by stars (the API does not sort). */
	async function awesome(
		topic: string,
		keyword: string | undefined,
		limit: number,
	): Promise<RegistryItem[]> {
		const lists = arr(
			await getJson(
				`${AWESOME}/api/v1/lists?topic=${encodeURIComponent(topic)}&sort=projects_count&order=desc&per_page=3`,
			),
		)
			.map(obj)
			.filter((l) => typeof l.id === "number");
		const byUrl = new Map<string, RegistryItem>();
		const failures: string[] = [];
		await Promise.all(
			lists.map(async (l) => {
				const kw = keyword ? `&keyword=${encodeURIComponent(keyword)}` : "";
				let projects: unknown[];
				try {
					projects = arr(
						await getJson(`${AWESOME}/api/v1/lists/${l.id}/projects?per_page=30${kw}`),
					);
				} catch (e) {
					// Lists hosted off GitHub 404 here; one bad list must not lose the others.
					failures.push((e as Error).message);
					return;
				}
				for (const x of projects) {
					const p = obj(x);
					const r = obj(p.repository);
					const full = str(r.full_name);
					const subject = full && trySubject(`gh:${full}`);
					if (!subject || r.archived === true) continue;
					const item = byUrl.get(subject) ?? {
						subject,
						name: full as string,
						description: short(r.description),
						license: str(r.license),
						repo: str(p.url),
						stars: num(r.stargazers_count),
						openIssues: num(r.open_issues_count),
						pushedAt: date(r.pushed_at),
						lists: [],
					};
					item.lists?.push(str(l.name) ?? String(l.id));
					byUrl.set(subject, item);
				}
			}),
		);
		if (failures.length === lists.length && failures.length) throw new Error(failures[0]);
		return [...byUrl.values()].sort((a, b) => (b.stars ?? 0) - (a.stars ?? 0)).slice(0, limit);
	}
}

const trySubject = (s: string): string | undefined => {
	try {
		return normalizeSubject(s);
	} catch {}
};

export type Registry = ReturnType<typeof createRegistry>;

const fmt = (n: number) => n.toLocaleString("en-US");
/** One item as compact text; every value from a third party has been cleaned and truncated. */
export function formatItem(i: RegistryItem): string {
	const bits = [
		i.version && (/^v\d/i.test(i.version) ? i.version : `v${i.version}`),
		i.lastPublish && `published ${i.lastPublish}`,
		i.license,
		i.downloads && `${fmt(i.downloads.value)} downloads (${i.downloads.window})`,
		i.dependentRepos && `${fmt(i.dependentRepos)} dependent repos`,
		i.stars !== undefined && `${fmt(i.stars)} stars`,
		i.forks !== undefined && `${fmt(i.forks)} forks`,
		i.openIssues !== undefined && `${fmt(i.openIssues)} open issues`,
		i.pushedAt && `pushed ${i.pushedAt}`,
		i.archived && "ARCHIVED",
		i.deprecated && `status ${i.deprecated}`,
		i.scorecard &&
			`OpenSSF scorecard ${i.scorecard.score}${i.scorecard.date ? ` (${i.scorecard.date})` : ""}`,
	].filter(Boolean);
	const a = i.activity;
	const activity =
		a && Object.values(a).some((v) => v !== undefined)
			? `past year: ${[a.commits !== undefined && `${a.commits} commits`, a.committers !== undefined && `${a.committers} committers`, a.issues !== undefined && `${a.issues} issues (${a.issuesClosed ?? "?"} closed)`, a.pullRequestsMerged !== undefined && `${a.pullRequestsMerged} PRs merged`].filter(Boolean).join(", ")}`
			: undefined;
	return [
		`${i.subject}${bits.length ? ` | ${bits.join(" | ")}` : ""}`,
		i.description && `  ${i.description}`,
		i.repo && `  ${i.repo}`,
		activity && `  ${activity}`,
		i.lists?.length && `  in awesome lists: ${i.lists.join(", ")}`,
		i.dataSyncedAt && `  ecosyste.ms data synced ${i.dataSyncedAt}`,
	]
		.filter(Boolean)
		.join("\n");
}
