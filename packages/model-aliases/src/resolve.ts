import type { ExtensionContext } from "@earendil-works/pi-coding-agent";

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
