import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { initDeepPrompt } from "./prompt.ts";

/** `/init-deep`: have the agent create or update AGENTS.md, ARCHITECTURE.md, STRUCTURE.md and nested AGENTS.md. */
export default function (pi: ExtensionAPI) {
	pi.registerCommand("init-deep", {
		description:
			"Create or update AGENTS.md, ARCHITECTURE.md, STRUCTURE.md and nested AGENTS.md files for this repo",
		handler: async (args, ctx) => {
			await pi.sendUserMessage(initDeepPrompt(args.trim()), {
				deliverAs: ctx.isIdle() ? undefined : "followUp",
			});
		},
	});
}
