import { existsSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import type { CatalogItem } from "@rackrot/pi-core/usage";
import { agentsDir, discoverAgents, isAgentDisabled } from "./store.ts";

/** Workflow names (file stems of `*.js`) from this package and the project and global workflow dirs. */
export function discoverWorkflows(packageDir: string, agentDir: string, cwd: string): string[] {
	const names = new Set<string>();
	for (const dir of [
		join(packageDir, "workflows"),
		join(cwd, ".pi", "workflows"),
		join(cwd, ".agents", "workflows"),
		join(agentDir, "workflows"),
	])
		if (existsSync(dir))
			for (const f of readdirSync(dir)) if (f.endsWith(".js")) names.add(basename(f, ".js"));
	return [...names].sort();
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
