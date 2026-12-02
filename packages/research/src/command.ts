import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { formatCheck, runCheck } from "./check.ts";
import { entryHeader, staleOf } from "./format.ts";
import type { Runtime } from "./runtime.ts";
import { installTimer, removeTimer, timerInstalled } from "./timer.ts";

const SUBS: Record<string, string> = {
	list: "Every recorded entry visible here, stale ones marked",
	show: "show <id>: one entry in full",
	rm: "rm <id>: delete an entry (asks first); only you can, the agent cannot",
	check: "Look up the latest package versions now",
	status: "Counts, stale entries, models, schedule",
	timer: "install | remove the systemd timer for scheduled version checks",
};

/** `/research <sub>`: review and delete what the agent recorded. */
export function registerResearchCommand(pi: ExtensionAPI, rt: Runtime) {
	pi.registerCommand("research", {
		description: `Recorded research: ${Object.keys(SUBS).join(", ")}`,
		getArgumentCompletions: (prefix) => {
			const tokens = prefix.split(/\s+/);
			const last = tokens.at(-1) ?? "";
			const options =
				tokens.length === 1
					? Object.entries(SUBS)
					: tokens[0] === "timer" && tokens.length === 2
						? [
								["install", ""],
								["remove", ""],
							]
						: [];
			const items = options
				.filter(([name]) => name.startsWith(last))
				.map(([name, description]) => ({
					value: [...tokens.slice(0, -1), name].join(" "),
					label: name,
					description,
				}));
			return items.length ? items : null;
		},
		handler: async (args, ctx) => {
			const [sub = "", arg] = args.trim().split(/\s+/).filter(Boolean);
			const say = (t: string, level: "info" | "warning" | "error" = "info") =>
				ctx.ui.notify(t, level);
			if (!(sub in SUBS))
				return say(
					`usage: /research <sub>\n${Object.entries(SUBS)
						.map(([k, v]) => `  ${k}: ${v}`)
						.join("\n")}`,
				);
			try {
				const db = rt.db();
				const scope = await rt.scope(ctx.cwd);
				const now = new Date();
				const id = Number(arg);
				switch (sub) {
					case "list": {
						const rows = db.list(scope);
						return say(
							rows.length
								? rows
										.map(
											(e) =>
												`${staleOf(e, now).stale ? "STALE " : "      "}${entryHeader(e, now)} | ${e.title}`,
										)
										.join("\n")
								: "nothing recorded yet",
						);
					}
					case "show": {
						const e = Number.isInteger(id) ? db.get(id) : undefined;
						if (!e) return say("usage: /research show <id>", "warning");
						const st = staleOf(e, now);
						return say(
							`${entryHeader(e, now)}\n${st.stale ? `STALE: ${st.reasons.join("; ")}` : "fresh"}\n${e.title}\n\n${e.summary}\n\n${e.findings}\n\n${e.sources.map((s) => s.url).join("\n")}`,
						);
					}
					case "rm": {
						const e = Number.isInteger(id) ? db.get(id) : undefined;
						if (!e) return say("usage: /research rm <id>", "warning");
						if (!(await ctx.ui.confirm("Delete research", `${entryHeader(e, now)}\n${e.title}`)))
							return;
						db.remove(e.id);
						return say(`deleted #${e.id} ${e.subject}`);
					}
					case "check":
						return say(formatCheck(await runCheck(db, rt.registry(ctx.cwd), scope)));
					case "status": {
						const rows = db.list(scope);
						const stale = rows.filter((e) => staleOf(e, now).stale).length;
						const cfg = rt.config(ctx.cwd);
						return say(
							[
								`${rows.length} entries here, ${stale} stale`,
								`embedding ${cfg.embedding.provider}:${cfg.embedding.model}; reranker ${cfg.reranker.provider}`,
								`ecosyste.ms email: ${cfg.email ? "set" : "not set (anonymous rate limit)"}`,
								`version check schedule: ${cfg.check.schedule}; timer: ${timerInstalled() ? "installed" : "not installed"}`,
							].join("\n"),
						);
					}
					case "timer": {
						const cfg = rt.config(ctx.cwd);
						if (arg === "install") installTimer(cfg);
						else if (arg === "remove") removeTimer();
						else return say("usage: /research timer install|remove", "warning");
						return say(`timer ${arg}ed`);
					}
				}
			} catch (e) {
				say(`research ${sub}: ${(e as Error).message}`, "error");
			}
		},
	});
}
