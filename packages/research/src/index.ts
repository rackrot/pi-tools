import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { registerConfigSection } from "@rackrot/pi-core/config-ui";
import { missingModels } from "@rackrot/pi-core/retrieval";
import { registerResearchCommand } from "./command.ts";
import { registerRegistryTools } from "./registry-tools.ts";
import { createRuntime } from "./runtime.ts";
import { registerResearchTools } from "./tools.ts";

export default function (pi: ExtensionAPI) {
	const rt = createRuntime();
	registerResearchTools(pi, rt);
	registerRegistryTools(pi, rt);
	registerResearchCommand(pi, rt);

	registerConfigSection({
		id: "research",
		label: "Research",
		example: { research: { email: "you@example.com", check: { schedule: "manual" } } },
		fields: [
			{
				path: ["research", "email"],
				label: "ecosyste.ms email",
				description:
					"Sent to ecosyste.ms in the User-Agent for its higher rate limit. Global config only: a project file is ignored",
				kind: "text",
			},
			{
				path: ["research", "check", "schedule"],
				label: "Version check schedule",
				description:
					"manual, daily, weekly or monthly: how often `pi-research check` runs once the timer is installed (default manual)",
				kind: "enum",
				values: ["manual", "daily", "weekly", "monthly"],
			},
			{
				path: ["research", "check", "scheduleTime"],
				label: "Schedule time",
				description: "Local HH:MM (default 03:00)",
				kind: "text",
			},
			{
				path: ["research", "check", "scheduleDay"],
				label: "Schedule weekday",
				description: "Weekly run day (default mon)",
				kind: "enum",
				values: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
			},
			{
				path: ["research", "check", "scheduleDayOfMonth"],
				label: "Schedule day of month",
				description: "Monthly run day, 1-28 (default 1)",
				kind: "number",
			},
		],
		summary: (ctx) => {
			const cfg = rt.config(ctx.cwd);
			return `embedding ${cfg.embedding.provider}, reranker ${cfg.reranker.provider}; email ${cfg.email ? "set" : "unset"}; version check ${cfg.check.schedule}`;
		},
	});

	pi.on("session_start", (_event, ctx) => {
		// In the background, so session start never waits on the database or a model.
		setImmediate(async () => {
			try {
				const cfg = rt.config(ctx.cwd);
				const missing = missingModels([cfg.embedding, cfg.reranker]);
				if (missing.length && ctx.hasUI)
					ctx.ui.notify(
						`research: ${missing.join(", ")} will be downloaded from Hugging Face on first use (once)`,
						"info",
					);
				rt.backfill(ctx.cwd, await rt.scope(ctx.cwd));
			} catch {}
		});
	});

	pi.on("session_shutdown", () => rt.close());
}
