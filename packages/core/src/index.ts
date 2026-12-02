import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import cacheTtl from "./cache-ttl/index.ts";
import codebaseMemory from "./codebase-memory/index.ts";
import { registerConfigCommand, registerConfigSection, registerInitCommand } from "./config-ui.ts";
import contextBar from "./context/bar.ts";
import contextCommand from "./context/index.ts";
import initDeep from "./init-deep/index.ts";
import { retrievalSection } from "./retrieval-config.ts";
import thinkingBinding from "./thinking-binding/index.ts";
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
	usage(pi);
	registerConfigSection({
		id: "core",
		label: "Core",
		example: { codebaseMemory: { enabled: true } },
		fields: [
			{
				path: ["codebaseMemory", "enabled"],
				label: "codebase-memory indexing",
				description:
					"Start the codebase-memory-mcp daemon and index the working directory at session start (default true).",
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
