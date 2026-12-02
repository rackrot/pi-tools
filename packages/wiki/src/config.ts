import { readConfigLayers } from "@rackrot/pi-core/config";
import { ALIAS_PROVIDER } from "@rackrot/pi-core/model-alias";
import { type ModelRef, parseRef, splitModel } from "@rackrot/pi-core/model-call";
import { parseSchedule, type Schedule } from "@rackrot/pi-core/timer";
import { loadConfig as loadMemoryConfig } from "@rackrot/pi-memory/src/config.ts";

export interface WikiConfig {
	enabled: boolean;
	/** The memory vault root (`memory.root`); the wiki is a sibling of the agent folder. Undefined until memory is set up. */
	root?: string;
	/** pi-memory's agent folder, which the wiki must never write into. */
	agentDir: string;
	/** Folder name under the root. */
	name: string;
	/** Concrete `provider/model`; no default and no fallback to the session model. */
	model?: ModelRef;
	maxPagesPerIngest: number;
	/** Transcript characters ingested per drain; the rest stays queued. Default 120000. */
	maxCharsPerRun?: number;
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json =>
	v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {};

/** A plain folder name: one segment, no separators, no dot-names. Anything else is ignored. */
export const folderName = (v: unknown) =>
	typeof v === "string" && /^[^\\/.][^\\/]*$/.test(v.trim()) ? v.trim() : undefined;

/**
 * Reads the `wiki` key of the rackrot config. `name` comes from the global layer only, so a
 * checked-in project config cannot redirect where the wiki writes; the root is memory's.
 */
export function loadConfig(cwd: string, agentDir?: string): WikiConfig & Schedule {
	const [g, p] = readConfigLayers("wiki", cwd, agentDir).map(obj);
	const both = [g, p];
	const pick = <T>(f: (j: Json) => T | undefined) => both.map(f).reduce((a, b) => b ?? a);
	const memory = loadMemoryConfig(cwd, agentDir);
	const ref = pick((j) => parseRef(j.model));
	const name = folderName(g.name) ?? "Wiki";
	return {
		...parseSchedule(both),
		enabled: pick((j) => (typeof j.enabled === "boolean" ? j.enabled : undefined)) ?? false,
		// A wiki folder named like the agent folder would be read back as Global-tier memory notes.
		root: name.toLowerCase() === memory.agentDir.toLowerCase() ? undefined : memory.root,
		agentDir: memory.agentDir,
		name,
		model: ref && splitModel(ref.model).provider !== ALIAS_PROVIDER ? ref : undefined,
		maxPagesPerIngest:
			pick((j) =>
				Number.isInteger(j.maxPagesPerIngest) && (j.maxPagesPerIngest as number) > 0
					? (j.maxPagesPerIngest as number)
					: undefined,
			) ?? 10,
		maxCharsPerRun:
			pick((j) =>
				Number.isInteger(j.maxCharsPerRun) && (j.maxCharsPerRun as number) > 0
					? (j.maxCharsPerRun as number)
					: undefined,
			) ?? 120_000,
	};
}
