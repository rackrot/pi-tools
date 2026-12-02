import { configPath, editConfig, readConfig } from "@rackrot/pi-core/config";
import { type DecisionConfig, parseDecision } from "@rackrot/pi-core/decision";
import type { ModelProviderConfig } from "@rackrot/pi-core/retrieval";
import { parseProviderBlock, resolveRetrieval } from "@rackrot/pi-core/retrieval-config";

/**
 * How much of a skill the system prompt carries.
 * - full: the SKILL.md body
 * - description: name, description and path (pi's default listing)
 * - title: name only
 * - hidden: nothing; reachable through skill_search
 */
export const MODES = ["full", "description", "title", "hidden"] as const;
export type Mode = (typeof MODES)[number];

export const SETTINGS_KEY = "skillIndex";
export const DEFAULT_MODE: Mode = "title";
export const DEFAULT_LIMIT = 5;

export interface Config {
	default: Mode;
	/** Exact names or `*` globs. */
	skills: Record<string, Mode>;
	limit: number;
	embedding: ModelProviderConfig;
	reranker: ModelProviderConfig;
	decision: DecisionConfig;
}

const isMode = (v: unknown): v is Mode => MODES.includes(v as Mode);

type Json = Record<string, unknown>;

const isObj = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);

/** One config layer: every field optional, provider blocks partial. */
export interface LayerConfig {
	default?: Mode;
	skills?: Record<string, Mode>;
	limit?: number;
	embedding?: Partial<ModelProviderConfig>;
	reranker?: Partial<ModelProviderConfig>;
	decision?: Partial<DecisionConfig>;
}

/**
 * One config layer; invalid parts are dropped. `models` is false for the project layer: the
 * embedding, reranker and decision blocks name endpoints that receive skill text and the
 * environment variable whose key is sent to them, so a checked-in project config cannot set them.
 */
export function parseLayer(raw: unknown, models = true): LayerConfig {
	const out: LayerConfig = {};
	if (!isObj(raw)) return out;
	const r = raw;
	if (models) {
		for (const k of ["embedding", "reranker"] as const) {
			const block = parseProviderBlock(r[k]);
			if (Object.keys(block).length) out[k] = block;
		}
		const decision = parseDecision(r.decision);
		if (Object.keys(decision).length) out.decision = decision;
	}
	if (isMode(r.default)) out.default = r.default;
	if (typeof r.limit === "number" && Number.isInteger(r.limit) && r.limit >= 1) out.limit = r.limit;
	if (r.skills && typeof r.skills === "object" && !Array.isArray(r.skills)) {
		out.skills = {};
		for (const [k, v] of Object.entries(r.skills)) if (isMode(v)) out.skills[k] = v;
	}
	return out;
}

/**
 * Merge layers, later wins. Skill maps merge key by key. `shared` is the shared `retrieval` block;
 * the layers' own embedding, reranker and decision blocks override it.
 */
export function mergeLayers(layers: LayerConfig[], shared?: unknown): Config {
	const cfg: Config = {
		default: DEFAULT_MODE,
		skills: {},
		limit: DEFAULT_LIMIT,
		...resolveRetrieval(shared),
	};
	for (const l of layers) {
		if (l.default) cfg.default = l.default;
		if (l.limit) cfg.limit = l.limit;
		Object.assign(cfg.skills, l.skills);
		for (const k of ["embedding", "reranker", "decision"] as const) Object.assign(cfg[k], l[k]);
	}
	return cfg;
}

export function loadLayers(cwd: string): LayerConfig[] {
	return (["global", "project"] as const).map((s) =>
		parseLayer(readConfig(configPath(s, cwd))[SETTINGS_KEY], s === "global"),
	);
}

const globToRegex = (g: string) =>
	new RegExp(
		`^${g
			.split("*")
			.map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
			.join(".*")}$`,
	);

/** Exact name wins, then the longest matching glob, then the default. */
export function modeOf(name: string, cfg: Config): Mode {
	const exact = cfg.skills[name];
	if (exact) return exact;
	let best: { len: number; mode: Mode } | undefined;
	for (const [pattern, mode] of Object.entries(cfg.skills)) {
		if (!pattern.includes("*") || !globToRegex(pattern).test(name)) continue;
		if (!best || pattern.length > best.len) best = { len: pattern.length, mode };
	}
	return best?.mode ?? cfg.default;
}

/** Returns a copy of config data with one skill's mode set, or cleared when `mode` is undefined. */
export function applySkillMode(
	data: Json,
	skill: string | "*default",
	mode: Mode | undefined,
): Json {
	const next: Json = { ...data };
	const block = { ...((next[SETTINGS_KEY] as Json | undefined) ?? {}) };
	if (skill === "*default") {
		if (mode) block.default = mode;
		else delete block.default;
	} else {
		const skills = { ...((block.skills as Record<string, unknown> | undefined) ?? {}) };
		if (mode) skills[skill] = mode;
		else delete skills[skill];
		if (Object.keys(skills).length) block.skills = skills;
		else delete block.skills;
	}
	if (Object.keys(block).length) next[SETTINGS_KEY] = block;
	else delete next[SETTINGS_KEY];
	return next;
}

export function saveSkillMode(path: string, skill: string | "*default", mode: Mode | undefined) {
	editConfig(path, (data) => applySkillMode(data, skill, mode));
}
