import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { readConfigLayers } from "../config.ts";
import { isObject } from "../json.ts";
import { classifyBash } from "./classify.ts";

/** `toolNudge.enabled` from the rackrot config, project over global; on unless set to false. */
export function toolNudgeEnabled(layers: unknown[]): boolean {
	const set = layers
		.map((l) => (isObject(l) ? l.enabled : undefined))
		.filter((v) => v !== undefined);
	return set.at(-1) !== false;
}

/**
 * Steers models off bash for file I/O. A bash command that is a plain read (`cat`, `head`, `sed -n`),
 * a one-file `sed -i` or a whole-file write (`cat > f <<EOF`, `echo > f`) is blocked once with the
 * matching tool to use; sending the identical command again goes through, so a wrong guess costs
 * one turn. Skips nested calls (codemode) and tools that are not active (subagents, denied tools).
 */
export default function toolNudge(pi: ExtensionAPI): void {
	const seen = new Set<string>();
	pi.on("session_start", () => seen.clear());

	pi.on("tool_call", (event, ctx) => {
		if (event.toolName !== "bash" || event.parentToolCallId) return;
		const command = (event.input as { command?: unknown }).command;
		if (typeof command !== "string") return;
		const nudge = classifyBash(command);
		if (!nudge || !pi.getActiveTools().includes(nudge.tool)) return;
		if (!toolNudgeEnabled(readConfigLayers("toolNudge", ctx.cwd))) return;
		const key = command.trim().replace(/\s+/g, " ");
		if (seen.has(key)) return;
		seen.add(key);
		return { block: true, reason: nudge.reason };
	});
}
