import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { AliasConfig } from "./config.ts";
import { pickEntry } from "./select.ts";
import { loadState } from "./state.ts";

/** Provider the alias models are listed under. */
export const ALIAS_PROVIDER = "alias";

/** Entries whose model exists and has credentials. */
export function usableEntries(
	entries: string[],
	registry: Pick<ExtensionContext["modelRegistry"], "getAvailable">,
): string[] {
	const available = new Set(registry.getAvailable().map((m) => `${m.provider}/${m.id}`));
	return entries.filter((entry) => available.has(entry));
}

/** Concrete `provider/model` entries of an alias in the order to try them; empty if unknown or unusable. */
export function aliasCandidates(
	registry: Pick<ExtensionContext["modelRegistry"], "getAvailable">,
	config: AliasConfig,
	name: string,
): string[] {
	const rest = usableEntries(config.aliases[name] ?? [], registry);
	const state = loadState();
	const ordered: string[] = [];
	while (rest.length) {
		const next = pickEntry(rest, state, Date.now()) as string;
		ordered.push(next);
		rest.splice(rest.indexOf(next), 1);
	}
	return ordered;
}
