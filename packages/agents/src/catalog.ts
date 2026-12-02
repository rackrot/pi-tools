import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { CatalogItem } from "@rackrot/pi-core/usage";
import { agentsDir, discoverAgents, isAgentDisabled } from "./store.ts";

/** Workflow script files by name; a later dir (project, global) replaces the package's. */
function workflowFiles(packageDir: string, agentDir: string, cwd: string): Map<string, string> {
	const files = new Map<string, string>();
	for (const dir of [
		join(packageDir, "workflows"),
		join(cwd, ".pi", "workflows"),
		join(cwd, ".agents", "workflows"),
		join(agentDir, "workflows"),
	])
		if (existsSync(dir))
			for (const f of readdirSync(dir))
				if (f.endsWith(".js")) files.set(basename(f, ".js"), join(dir, f));
	return files;
}

/** Workflow names (file stems of `*.js`) from this package and the project and global workflow dirs. */
export function discoverWorkflows(packageDir: string, agentDir: string, cwd: string): string[] {
	return [...workflowFiles(packageDir, agentDir, cwd).keys()].sort();
}

/** Each workflow with the text after the dash on its header comment's first line (`name.js — what it does`). */
export function workflowSummaries(
	packageDir: string,
	agentDir: string,
	cwd: string,
): { name: string; summary: string }[] {
	return [...workflowFiles(packageDir, agentDir, cwd)]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([name, file]) => {
			const first = readFileSync(file, "utf8").match(/^\s*\/\*\*\s*\n?\s*\*\s*(.+)$/m)?.[1] ?? "";
			return { name, summary: first.replace(/^\S+\s+[—-]\s+/, "").trim() };
		});
}

/**
 * What the usage log should count as available: agents that are not disabled, and workflows.
 * `extra` is agent names already known from settings.
 */
export function usageCatalog(
	packageDir: string,
	agentDir: string,
	cwd: string,
	extra: string[],
): CatalogItem[] {
	const dirs = [agentsDir("global", agentDir, cwd), agentsDir("project", agentDir, cwd)];
	return [
		...discoverAgents(packageDir, agentDir, cwd, extra)
			.filter((n) => !dirs.some((d) => isAgentDisabled(d, n)))
			.map((name) => ({ kind: "agent" as const, name, source: "pi-agents" })),
		...discoverWorkflows(packageDir, agentDir, cwd).map((name) => ({
			kind: "workflow" as const,
			name,
			source: "pi-agents",
		})),
	];
}
