import { readConfigLayers } from "@rackrot/pi-core/config";
import { ALL_ON, GUARD_NAMES, type Guards } from "./guard.ts";

const obj = (v: unknown): Record<string, unknown> =>
	v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** Guard switches from the global then project layer (project wins); unset or non-boolean means on. */
export function loadGuards(cwd: string): Guards {
	const [global, project] = readConfigLayers("jj", cwd).map((l) => obj(obj(l).guards));
	const merged = { ...global, ...project };
	return Object.fromEntries(
		GUARD_NAMES.map((n) => [n, typeof merged[n] === "boolean" ? merged[n] : ALL_ON[n]]),
	) as Guards;
}
