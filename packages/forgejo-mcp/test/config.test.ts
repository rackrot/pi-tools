import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { configIssues, defaultMismatches } from "@rackrot/pi-core/config-schema";
import { authHeader, buildServer, parseConfig } from "../src/config.ts";
import { forgejoMcpSchema } from "../src/config-schema.ts";

test("no host means no config", () => {
	assert.equal(parseConfig(undefined), undefined);
	assert.equal(parseConfig({ token: "x" }), undefined);
});

test("disabled unless enabled: true", () => {
	assert.equal(parseConfig({ host: "h" })?.enabled, false);
	assert.equal(parseConfig({ host: "h", enabled: "yes" })?.enabled, false);
	assert.equal(parseConfig({ host: "h", enabled: true })?.enabled, true);
});

test("host is normalised and defaults apply", () => {
	const c = parseConfig({ host: "https://git.example.com/mcp" });
	assert.equal(c?.host, "git.example.com");
	assert.equal(c?.token, "${FORGEJO_TOKEN}");
	assert.equal(c?.exposure, "deferred");
});

test("buildServer hides curated tools and lets overrides win", () => {
	const s = buildServer(
		parseConfig({ host: "h", toolExposure: { fork_repo: "deferred", bogus: "x" } })!,
	);
	assert.equal(s.url, "https://h/mcp");
	assert.equal(s.toolExposure["*team*"], "hidden");
	assert.equal(s.toolExposure.fork_repo, "deferred");
	assert.equal(s.toolExposure.bogus, undefined);
});

test("curate:false hides nothing", () => {
	assert.deepEqual(buildServer(parseConfig({ host: "h", curate: false })!).toolExposure, {});
});

test("authHeader wraps commands", () => {
	assert.equal(authHeader("abc"), "token abc");
	assert.equal(authHeader("!pass forgejo"), '!echo "token $(pass forgejo)"');
});

const schema = JSON.parse(
	readFileSync(new URL("../../core/schema/rackrot-config.schema.json", import.meta.url), "utf8"),
);

test("the forgejoMcp schema matches the parser: defaults and bad values", () => {
	assert.deepEqual(
		defaultMismatches(schema.properties.forgejoMcp, parseConfig({ host: "git.example.com" })),
		[],
	);
	const block = forgejoMcpSchema.forgejoMcp;
	assert.deepEqual(
		configIssues(
			block,
			{ host: "git.example.com", toolExposure: { "*wiki*": "hidden" } },
			"project",
		),
		[],
	);
	assert.ok(configIssues(block, { exposure: "visible" }, "global").length);
	assert.ok(configIssues(block, { toolExposure: { x: "maybe" } }, "global").length);
});
