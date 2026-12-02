import { homedir } from "node:os";
import { isAbsolute, resolve } from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { readConfigLayers } from "@rackrot/pi-core/config";
import { DEFAULT_DECISION, type DecisionConfig, parseDecision } from "@rackrot/pi-core/decision";
import { type ModelRef, parseRef } from "@rackrot/pi-core/model-call";
import {
	DEFAULT_EMBEDDING,
	DEFAULT_RERANKER,
	type ModelProviderConfig,
} from "@rackrot/pi-core/retrieval";
import { normalizeTag } from "./note.ts";

export const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

export interface SummaryConfig {
	enabled: boolean;
	/** No default: without a model the summary worker is skipped (never the session's model). */
	model?: ModelRef;
	/** Notes added/updated/archived since the last summary before the worker runs at shutdown. */
	minChanges: number;
	timeoutSeconds: number;
}

export interface CaptureConfig {
	enabled: boolean;
	/** Falls back to `summary.model`; with neither, capture is skipped (never the session model). */
	model?: ModelRef;
	/** Run after this many finished agent runs (one per user message). */
	everyTurns: number;
	/** Notes written per run, at most. */
	maxNotes: number;
	/** `auto` writes notes; `stage` writes them to the project's Inbox/ for review. */
	mode: "auto" | "stage";
	timeoutSeconds: number;
}

export interface ValidateConfig {
	enabled: boolean;
	/** No default and no fallback (not even to the consolidate model): the check must be independent. */
	model?: ModelRef;
	/** Validator calls per project and run, at most. */
	maxPerRun: number;
	timeoutSeconds: number;
}

export interface ConsolidateConfig {
	enabled: boolean;
	/** Falls back to `summary.model` like capture; with neither, merges are only queued for review. */
	model?: ModelRef;
	/** `auto` applies verdicts above `autoThreshold`; `review` applies nothing and lists every verdict in Inbox/. */
	mode: "auto" | "review";
	/** How often a session or the systemd timer starts a whole-vault run; `manual` never does. */
	schedule: "manual" | "daily" | "weekly" | "monthly";
	/** Local `HH:MM` the daily, weekly and monthly runs start at. */
	scheduleTime: string;
	/** Weekday of the weekly run. */
	scheduleDay: (typeof WEEKDAYS)[number];
	/** Day of the monthly run; capped at 28 so every month has it. */
	scheduleDayOfMonth: number;
	autoThreshold: number;
	/** Verdicts from here up to `autoThreshold` are listed for review. */
	reviewThreshold: number;
	/** Opt-in cap on model-driven changes per run; unset means uncapped. */
	maxChanges?: number;
	supersededDays: number;
	logDays: number;
	logRetentionDays: number;
	/** Days unused to importance points lost; the largest threshold reached applies. */
	decay: Record<number, number>;
	/** Promotion and tier moves from the usage log. */
	usage: {
		promoteSessions: number;
		promoteWindowDays: number;
		tierUpProjects: number;
		tierUpWindowDays: number;
		tierDownDays: number;
	};
	/** Combining small notes that share a tag into one topic note. */
	topic: { minNotes: number; maxChars: number; smallChars: number };
	lifecycle: {
		/** Delete archived notes after `deleteAfterDays`; the first batch needs a human's approval. */
		delete: boolean;
		/** Days in the archive to deletion, by stored importance; importances not listed are never deleted. */
		deleteAfterDays: Record<number, number>;
	};
	timeoutSeconds: number;
	/** Second pass over the review inbox by a separate model. */
	validate: ValidateConfig;
}

export interface MemoryConfig {
	/** Git repo / Obsidian vault root. Read from the global layer only. */
	root?: string;
	/** Folder under root where the agent may write. */
	agentDir: string;
	/** Folder under agentDir holding one subfolder per project. */
	projects: string;
	project?: string;
	autoInject: boolean;
	/** 0 commits only at session end. */
	commitIntervalMinutes: number;
	push: "session" | "never";
	injectBudgetChars: number;
	summary: SummaryConfig;
	capture: CaptureConfig;
	consolidate: ConsolidateConfig;
	/** Tags added to the built-in vocabulary the models are told to prefer. */
	tags: { vocabulary: string[] };
	embedding: ModelProviderConfig;
	reranker?: ModelProviderConfig;
	/** Optional System One checks on writes and searches. Global layer only: it names a remote endpoint that receives note text. */
	decision: DecisionConfig & {
		/** Injection blocks a write, so it needs more certainty than advice does. */
		injectionThreshold: number;
	};
}

type Json = Record<string, unknown>;
const unit = (v: unknown) => (typeof v === "number" && v >= 0 && v <= 1 ? v : undefined);
const obj = (v: unknown): Json =>
	v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {};

/** A relative folder path without `.` or `..` segments, trimmed of slashes; anything else is ignored. */
function folder(v: unknown): string | undefined {
	if (typeof v !== "string") return;
	const p = v.replace(/^[\\/]+|[\\/]+$/g, "");
	const plain = p.split(/[\\/]/).every((s) => s && s !== "." && s !== "..");
	return p && !isAbsolute(v) && plain ? p : undefined;
}

/** Copies the valid fields of a provider block. */
function provider(raw: unknown): Partial<ModelProviderConfig> {
	const r = obj(raw);
	const out: Partial<ModelProviderConfig> = {};
	if (r.provider === "onnx" || r.provider === "http" || r.provider === "none")
		out.provider = r.provider;
	for (const k of ["model", "baseUrl", "apiKeyEnv"] as const)
		if (typeof r[k] === "string" && r[k]) out[k] = r[k];
	return out;
}

/** Later blocks win. Returns undefined when none sets anything and there is no default. */
const mergeProvider = (base: ModelProviderConfig | undefined, blocks: unknown[]) => {
	const parts = blocks.map(provider).filter((p) => Object.keys(p).length);
	if (!parts.length) return base;
	return Object.assign({}, base ?? DEFAULT_RERANKER, ...parts) as ModelProviderConfig;
};

/**
 * Reads the `memory` key of the rackrot config. `root`, `agentDir` and `projects` come from the
 * global layer only, so a checked-in project config can never redirect where the agent writes.
 */
export function loadConfig(cwd: string, agentDir: string = getAgentDir()): MemoryConfig {
	const [g, p] = readConfigLayers("memory", cwd, agentDir).map(obj);
	const skill = readConfigLayers("skillIndex", cwd, agentDir).map(obj);
	const both = [g, p];
	const pick = <T>(f: (j: Json) => T | undefined) => both.map(f).reduce((a, b) => b ?? a);

	const root = typeof g.root === "string" && g.root ? g.root : undefined;
	const interval = pick((j) =>
		typeof j.commitIntervalMinutes === "number" && j.commitIntervalMinutes >= 0
			? j.commitIntervalMinutes
			: undefined,
	);
	const budget = pick((j) =>
		Number.isInteger(j.injectBudgetChars) && (j.injectBudgetChars as number) > 0
			? (j.injectBudgetChars as number)
			: undefined,
	);
	const sums = both.map((j) => obj(j.summary));
	const sum = <T>(f: (j: Json) => T | undefined) => sums.map(f).reduce((a, b) => b ?? a);
	const caps = both.map((j) => obj(j.capture));
	const cap = <T>(f: (j: Json) => T | undefined) => caps.map(f).reduce((a, b) => b ?? a);
	const cons = both.map((j) => obj(j.consolidate));
	const con = <T>(f: (j: Json) => T | undefined) => cons.map(f).reduce((a, b) => b ?? a);
	const vals = cons.map((j) => obj(j.validate));
	const val = <T>(f: (j: Json) => T | undefined) => vals.map(f).reduce((a, b) => b ?? a);
	const posInt = (v: unknown) =>
		Number.isInteger(v) && (v as number) > 0 ? (v as number) : undefined;
	const dayMap = (raw: unknown) => {
		const entries = Object.entries(obj(raw)).filter(([d, n]) => posInt(Number(d)) && posInt(n));
		return entries.length
			? Object.fromEntries(entries.map(([d, n]) => [d, n as number]))
			: undefined;
	};
	const uses = cons.map((j) => obj(j.usage));
	const use = (k: string, d: number) => uses.map((j) => posInt(j[k])).reduce((a, b) => b ?? a) ?? d;
	const tops = cons.map((j) => obj(j.topic));
	const top = (k: string, d: number) => tops.map((j) => posInt(j[k])).reduce((a, b) => b ?? a) ?? d;
	const decay = con((j) => dayMap(j.decay));
	const lives = cons.map((j) => obj(j.lifecycle));
	const life = <T>(f: (j: Json) => T | undefined) => lives.map(f).reduce((a, b) => b ?? a);
	const autoThreshold = con((j) => unit(j.autoThreshold)) ?? 0.9;
	return {
		root: root && resolve(root.replace(/^~(?=$|[\\/])/, homedir())),
		agentDir: folder(g.agentDir) ?? "Agent",
		projects: folder(g.projects) ?? "Projects",
		project: pick((j) => (typeof j.project === "string" && j.project ? j.project : undefined)),
		autoInject: pick((j) => (typeof j.autoInject === "boolean" ? j.autoInject : undefined)) ?? true,
		commitIntervalMinutes: interval ?? 5,
		push:
			pick((j) => (j.push === "session" || j.push === "never" ? j.push : undefined)) ?? "session",
		injectBudgetChars: budget ?? 12000,
		summary: {
			enabled: sum((j) => (typeof j.enabled === "boolean" ? j.enabled : undefined)) ?? true,
			model: sum((j) => parseRef(j.model)),
			minChanges: sum((j) => posInt(j.minChanges)) ?? 3,
			timeoutSeconds: sum((j) => posInt(j.timeoutSeconds)) ?? 60,
		},
		decision: {
			...DEFAULT_DECISION,
			...parseDecision(g.decision),
			injectionThreshold: unit(obj(g.decision).injectionThreshold) ?? 0.7,
		},
		capture: {
			enabled: cap((j) => (typeof j.enabled === "boolean" ? j.enabled : undefined)) ?? true,
			model: cap((j) => parseRef(j.model)) ?? sum((j) => parseRef(j.model)),
			everyTurns: cap((j) => posInt(j.everyTurns)) ?? 10,
			maxNotes: cap((j) => posInt(j.maxNotes)) ?? 3,
			mode: cap((j) => (j.mode === "auto" || j.mode === "stage" ? j.mode : undefined)) ?? "auto",
			timeoutSeconds: cap((j) => posInt(j.timeoutSeconds)) ?? 60,
		},
		consolidate: {
			enabled: con((j) => (typeof j.enabled === "boolean" ? j.enabled : undefined)) ?? false,
			model: con((j) => parseRef(j.model)) ?? sum((j) => parseRef(j.model)),
			mode: con((j) => (j.mode === "auto" || j.mode === "review" ? j.mode : undefined)) ?? "auto",
			schedule:
				con((j) =>
					j.schedule === "manual" ||
					j.schedule === "daily" ||
					j.schedule === "weekly" ||
					j.schedule === "monthly"
						? j.schedule
						: undefined,
				) ?? "manual",
			scheduleTime:
				con((j) =>
					typeof j.scheduleTime === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(j.scheduleTime)
						? j.scheduleTime
						: undefined,
				) ?? "03:00",
			scheduleDay: con((j) => WEEKDAYS.find((d) => d === j.scheduleDay)) ?? "mon",
			scheduleDayOfMonth:
				con((j) =>
					posInt(j.scheduleDayOfMonth) && (j.scheduleDayOfMonth as number) <= 28
						? (j.scheduleDayOfMonth as number)
						: undefined,
				) ?? 1,
			autoThreshold,
			reviewThreshold: Math.min(con((j) => unit(j.reviewThreshold)) ?? 0.6, autoThreshold),
			maxChanges: con((j) => posInt(j.maxChanges)),
			supersededDays: con((j) => posInt(j.supersededDays)) ?? 30,
			logDays: con((j) => posInt(j.logDays)) ?? 90,
			logRetentionDays: con((j) => posInt(j.logRetentionDays)) ?? 15,
			decay: decay ?? { 7: 1, 30: 2, 90: 3, 180: 4 },
			usage: {
				promoteSessions: use("promoteSessions", 3),
				promoteWindowDays: use("promoteWindowDays", 7),
				tierUpProjects: use("tierUpProjects", 2),
				tierUpWindowDays: use("tierUpWindowDays", 30),
				tierDownDays: use("tierDownDays", 30),
			},
			topic: {
				minNotes: top("minNotes", 3),
				maxChars: top("maxChars", 4000),
				smallChars: top("smallChars", 400),
			},
			lifecycle: {
				delete: life((j) => (typeof j.delete === "boolean" ? j.delete : undefined)) ?? true,
				deleteAfterDays: life((j) => dayMap(j.deleteAfterDays)) ?? { 1: 30, 2: 90, 3: 180 },
			},
			timeoutSeconds: con((j) => posInt(j.timeoutSeconds)) ?? 120,
			validate: {
				enabled: val((j) => (typeof j.enabled === "boolean" ? j.enabled : undefined)) ?? false,
				model: val((j) => parseRef(j.model)),
				maxPerRun: val((j) => posInt(j.maxPerRun)) ?? 20,
				timeoutSeconds: val((j) => posInt(j.timeoutSeconds)) ?? 120,
			},
		},
		tags: {
			vocabulary: [
				...new Set(
					both.flatMap((j) => {
						const v = obj(j.tags).vocabulary;
						return Array.isArray(v) ? v.map(normalizeTag).filter(Boolean) : [];
					}),
				),
			],
		},
		embedding: mergeProvider(DEFAULT_EMBEDDING, [
			...skill.map((j) => j.embedding),
			...both.map((j) => j.embedding),
		]) as ModelProviderConfig,
		reranker: mergeProvider(undefined, [
			...skill.map((j) => j.reranker),
			...both.map((j) => j.reranker),
		]),
	};
}
