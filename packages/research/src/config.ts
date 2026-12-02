import { configPath, readConfig } from "@rackrot/pi-core/config";
import { type RetrievalConfig, resolveRetrieval } from "@rackrot/pi-core/retrieval-config";
import { parseSchedule, type Schedule } from "@rackrot/pi-core/timer";

export interface ResearchConfig extends RetrievalConfig {
	/** Sent to ecosyste.ms in the User-Agent for its higher "polite" rate limit. */
	email?: string;
	/** When the scheduled `pi-research check` runs. */
	check: Schedule;
}

const isObj = (v: unknown): v is Record<string, unknown> =>
	!!v && typeof v === "object" && !Array.isArray(v);

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Settings from the global config only. `retrieval` is the shared models block and `research`
 * overrides it. Nothing is read from the project layer: models name endpoints that receive text,
 * and the email is personal data that a checked-in `.pi/rackrot.json` must not carry.
 */
export function parseConfig(global: Record<string, unknown>): ResearchConfig {
	const own = isObj(global.research) ? global.research : {};
	return {
		...resolveRetrieval(global.retrieval, own),
		check: parseSchedule([isObj(own.check) ? own.check : {}]),
		email:
			typeof own.email === "string" && EMAIL.test(own.email.trim()) ? own.email.trim() : undefined,
	};
}

export const loadConfig = (cwd: string, agentDir?: string): ResearchConfig =>
	parseConfig(readConfig(configPath("global", cwd, agentDir)));
