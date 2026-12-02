import assert from "node:assert/strict";
import { test } from "node:test";
import { createRegistry, guardedFetch } from "../src/registry.ts";

const json = (body: unknown, init: ResponseInit = {}) =>
	new Response(JSON.stringify(body), {
		status: 200,
		headers: { "content-type": "application/json" },
		...init,
	});

/** A fetch that answers from `routes` (first matching substring) and records what it was asked. */
function stub(routes: Record<string, (req: Request) => Response>) {
	const seen: Request[] = [];
	const fetch = (async (input: Request) => {
		const req = input instanceof Request ? input : new Request(input);
		seen.push(req);
		const hit = Object.keys(routes).find((k) => req.url.includes(k));
		return hit ? routes[hit](req) : new Response("unrouted", { status: 599 });
	}) as typeof globalThis.fetch;
	return { fetch, seen };
}

test("registry reads stable versions, finds not-found and invalid subjects, and normalises every search source", async () => {
	const client = {
		bulkLookup: async () => ({
			results: new Map([
				// `latest_release_number` is the stable channel; the published one can be a prerelease.
				[
					"pkg:npm/zod",
					{
						name: "zod",
						latest_release_number: "4.6.7",
						latest_published_release_number: "5.0.0-rc.1",
						licenses: "MIT",
						dependent_repos_count: 0,
					},
				],
			]),
			failures: [],
		}),
	} as never;
	const { fetch } = stub({
		"/repos/o/r/releases/latest": () => new Response("{}", { status: 404 }),
		"/repos/o/r/tags": () => json([{ name: "v2.0.0" }]),
		"registry.npmjs.org/-/v1/search": () =>
			json({
				objects: [
					{
						package: {
							name: "joi",
							version: "18.3.2",
							description: "Schema\u0007 validation",
							date: "2026-11-04T00:00:00Z",
							links: { repository: "https://github.com/hapijs/joi" },
						},
						downloads: { weekly: 31 },
						dependents: "13581",
					},
				],
			}),
		"crates.io/api/v1/crates": () =>
			json({
				crates: [
					{
						name: "serde_json",
						max_stable_version: "1.0.1",
						recent_downloads: 5,
						updated_at: "2026-01-02T00:00:00Z",
					},
				],
			}),
		"azuresearch-usnc.nuget.org": () =>
			json({ data: [{ id: "Newtonsoft.Json", version: "13.0.4", totalDownloads: 9 }] }),
		"api.github.com/search/repositories": () =>
			json({
				items: [
					{
						full_name: "Colinhacks/Zod",
						stargazers_count: 44000,
						archived: false,
						license: { spdx_id: "MIT" },
					},
				],
			}),
		"/api/v1/lists?": () =>
			json([
				{ id: 1, name: "awesome-a" },
				{ id: 2, name: "awesome-b" },
				{ id: 3, name: "off-github" },
			]),
		"/lists/1/projects": () =>
			json([
				{
					url: "https://github.com/a/small",
					repository: { full_name: "a/small", stargazers_count: 10 },
				},
				{
					url: "https://github.com/a/big",
					repository: { full_name: "a/big", stargazers_count: 900 },
				},
				{
					url: "https://github.com/a/old",
					repository: { full_name: "a/old", stargazers_count: 5000, archived: true },
				},
			]),
		"/lists/2/projects": () =>
			json([
				{
					url: "https://github.com/a/big",
					repository: { full_name: "a/big", stargazers_count: 900 },
				},
			]),
		"/lists/3/projects": () => new Response("nope", { status: 404 }),
	});
	const r = createRegistry({ client, fetch });

	const info = await r.info(["npm:Zod", "npm:missing", "npm:.."]);
	assert.equal(info.items[0].version, "4.6.7");
	assert.equal(info.items[0].dependentRepos, undefined);
	assert.deepEqual(info.errors.map((e) => e.error.replace(/".*"/, "…")).sort(), [
		"invalid subject …",
		"not found",
	]);
	assert.deepEqual((await r.latest(["gh:o/r", "npm:zod"])).get("gh:o/r"), { version: "v2.0.0" });

	const first = async (q: object) => (await r.search(q as never))[0];
	assert.deepEqual(await first({ ecosystem: "npm", query: "x" }), {
		subject: "npm:joi",
		name: "joi",
		version: "18.3.2",
		description: "Schema validation",
		license: undefined,
		downloads: { value: 31, window: "weekly" },
		dependentRepos: 13581,
		lastPublish: "2026-11-04",
		repo: "https://github.com/hapijs/joi",
	});
	assert.equal((await first({ ecosystem: "crates", query: "x" })).subject, "crates:serde-json");
	assert.equal((await first({ ecosystem: "nuget", query: "x" })).subject, "nuget:newtonsoft.json");
	assert.equal((await first({ ecosystem: "gh", topic: "orm" })).subject, "gh:colinhacks/zod");

	// Awesome: merged across lists, de-duplicated, archived dropped, sorted by stars, a failing list skipped.
	const awesome = await r.search({ ecosystem: "awesome", topic: "python", keyword: "validation" });
	assert.deepEqual(
		awesome.map((a) => [a.subject, a.lists]),
		[
			["gh:a/big", ["awesome-a", "awesome-b"]],
			["gh:a/small", ["awesome-a"]],
		],
	);
	await assert.rejects(r.search({ ecosystem: "pypi", query: "x" }), /no search API/);
});

test("credentials and the email only go to their own hosts, redirects cannot leave the allowlist, and GitHub limits are explained", async () => {
	const { fetch, seen } = stub({
		"registry.npmjs.org": () => json({ objects: [] }),
		"api.github.com": () =>
			new Response("{}", { status: 403, headers: { "x-ratelimit-reset": "1796191200" } }),
		"awesome.ecosyste.ms/api/v1/lists?": () => json([]),
		"packages.ecosyste.ms": () => json([]),
		"/hop": () =>
			new Response(null, { status: 301, headers: { location: "https://evil.example/steal" } }),
	});
	const r = createRegistry({ email: "me@example.org", githubToken: "ghp_secret", fetch });

	await r.search({ ecosystem: "npm", query: "x" });
	await r.search({ ecosystem: "awesome", topic: "go" });
	await r.info(["npm:zod"]);
	await assert.rejects(
		r.search({ ecosystem: "gh", query: "x" }),
		/GitHub rate limit reached; resets at 2026-12-02T06:00:00\.000Z\.$/,
	);

	const by = (host: string) => seen.filter((q) => new URL(q.url).host === host);
	assert.equal(by("registry.npmjs.org")[0].headers.get("authorization"), null);
	assert.doesNotMatch(
		by("registry.npmjs.org")[0].headers.get("user-agent") ?? "",
		/me@example\.org/,
	);
	assert.equal(by("api.github.com")[0].headers.get("authorization"), "Bearer ghp_secret");
	for (const host of ["awesome.ecosyste.ms", "packages.ecosyste.ms"]) {
		assert.match(by(host)[0].headers.get("user-agent") ?? "", /mailto:me@example\.org/);
		assert.equal(by(host)[0].headers.get("authorization"), null);
	}

	const guarded = guardedFetch(fetch);
	await assert.rejects(guarded("https://awesome.ecosyste.ms/hop"), /not allowed/);
	assert.equal(
		seen.some((q) => q.url.includes("evil.example")),
		false,
	);
	await assert.rejects(guarded("http://169.254.169.254/latest"), /not allowed/);
});

test("latest reads npm directly, falls back to the mirror on failure, and treats a 404 as not found", async () => {
	let asked = 0;
	const client = {
		bulkLookup: async () => {
			asked++;
			return {
				results: new Map([["pkg:npm/lag", { latest_release_number: "0.2.0" }]]),
				failures: [],
			};
		},
	} as never;
	const ok = stub({ "registry.npmjs.org/lag/latest": () => json({ version: "0.3.0" }) });
	assert.deepEqual(
		(await createRegistry({ client, fetch: ok.fetch }).latest(["npm:lag"])).get("npm:lag"),
		{
			version: "0.3.0",
		},
	);
	assert.equal(asked, 0);

	const down = stub({ "registry.npmjs.org/lag/latest": () => new Response("", { status: 503 }) });
	assert.deepEqual(
		(await createRegistry({ client, fetch: down.fetch }).latest(["npm:lag"])).get("npm:lag"),
		{
			version: "0.2.0",
		},
	);

	const gone = stub({ "registry.npmjs.org/lag/latest": () => new Response("", { status: 404 }) });
	assert.deepEqual(
		(await createRegistry({ client, fetch: gone.fetch }).latest(["npm:lag"])).get("npm:lag"),
		{
			error: "not found",
		},
	);
	assert.equal(asked, 1);
});
