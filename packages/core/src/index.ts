import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import cacheTtl from "./cache-ttl/index.ts";
import codebaseMemory from "./codebase-memory/index.ts";
import { registerConfigCommand, registerConfigSection, registerInitCommand } from "./config-ui.ts";
import contextBar from "./context/bar.ts";
import contextCommand from "./context/index.ts";
import initDeep from "./init-deep/index.ts";
import { retrievalSection } from "./retrieval-config.ts";
import thinkingBinding from "./thinking-binding/index.ts";
import toolNudge from "./tool-nudge/index.ts";
import usage from "./usage/index.ts";

/**
 * Core rackrot extension: things we always want installed and enabled.
 * Each feature lives in its own directory and is registered here. Shared code for the other
 * packages lives in `lib.ts` and its submodules, not here.
 */
export default function (pi: ExtensionAPI) {
	thinkingBinding(pi);
	cacheTtl(pi);
	codebaseMemory(pi);
	toolNudge(pi);
	usage(pi);
	registerConfigSection({
		id: "core",
		label: "Core",
		example: { codebaseMemory: { enabled: true }, toolNudge: { enabled: true } },
		fields: [
			{
				path: ["codebaseMemory", "enabled"],
				label: "codebase-memory indexing",
				description:
					"Start the codebase-memory-mcp daemon and index the working directory at session start (default true).",
				kind: "boolean",
			},
			{
				path: ["toolNudge", "enabled"],
				label: "File-I/O nudge",
				description:
					"Block the first bash call that only reads or writes a file (cat, head, sed -n, sed -i, echo > f) and name the read/edit/write tool to use instead (default true).",
				kind: "boolean",
			},
		],
	});
	registerConfigSection(retrievalSection);
	contextCommand(pi);
	contextBar(pi);
	registerConfigCommand(pi);
	registerInitCommand(pi);
	initDeep(pi);
}
