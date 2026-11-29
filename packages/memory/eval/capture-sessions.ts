/**
 * Runs the capture prompt over windows of real pi sessions and prints the proposals next to the
 * user messages they came from, for a human to judge (no labels). Notes are not written.
 *
 *   node eval/capture-sessions.ts --pi --model anthropic/claude-haiku-5-5 --window 10 --windows 4 <session.jsonl>...
 */
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { CAPTURE_SYSTEM, capturePrompt, parseProposals } from "../src/capture.ts";
import { type Entry, transcriptOf } from "../src/digest.ts";
import { chat } from "./chat.ts";

const { values: a, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		"base-url": { type: "string" },
		model: { type: "string" },
		"api-key-env": { type: "string" },
		pi: { type: "boolean" },
		window: { type: "string", default: "10" },
		windows: { type: "string", default: "4" },
		max: { type: "string", default: "3" },
	},
});
if (!a.model || (!a.pi && !a["base-url"]))
	throw new Error("--model and either --base-url or --pi are required");
const backend = { baseUrl: a["base-url"], model: a.model, apiKeyEnv: a["api-key-env"], pi: a.pi };
const size = Number(a.window);
const max = Number(a.max);

for (const file of positionals) {
	const entries = readFileSync(file, "utf8")
		.split("\n")
		.filter(Boolean)
		.map((l) => JSON.parse(l) as Entry)
		.filter((e) => e.type === "message");
	// Windows of `size` user messages, as the worker would see them every `everyTurns` agent runs.
	const windows: Entry[][] = [];
	let cur: Entry[] = [];
	let users = 0;
	for (const e of entries) {
		if (e.message?.role === "user" && ++users > size) {
			windows.push(cur);
			cur = [];
			users = 1;
		}
		cur.push(e);
	}
	const picked = windows
		.filter((_, i) => i % Math.max(1, Math.floor(windows.length / Number(a.windows))) === 0)
		.slice(0, Number(a.windows));
	console.log(
		`\n##### ${file.split("/").at(-1)}: ${windows.length} windows, running ${picked.length}`,
	);
	for (const [i, w] of picked.entries()) {
		const { text, userMessages } = transcriptOf(w);
		const asks = w
			.filter((e) => e.message?.role === "user")
			.map((e) =>
				String(
					typeof e.message?.content === "string"
						? e.message.content
						: JSON.stringify(e.message?.content),
				)
					.replace(/\s+/g, " ")
					.slice(0, 110),
			);
		console.log(
			`\n--- window ${i + 1} (${userMessages} user messages, ${text.length} chars)\n${asks.map((s) => `  > ${s}`).join("\n")}`,
		);
		try {
			const notes = parseProposals(
				await chat(backend, CAPTURE_SYSTEM(max), capturePrompt([], text)),
				max,
			);
			console.log(
				notes.length
					? notes.map((n) => `  + [${n.type}] ${n.title}: ${n.body}`).join("\n")
					: "  (no notes)",
			);
		} catch (e) {
			console.log(`  ERR ${(e as Error).message.slice(0, 100)}`);
		}
	}
}
