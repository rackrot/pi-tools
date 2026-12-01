// Runs inside the zellij pane: `node viewer.ts <agent.output> <agent.ctl> <agent.ack>`.
// Prints the transcript; a typed line steers the agent, `/stop` stops it.
import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { tailLines } from "./tail.ts";

const MAX_RESULT_LINES = 3;

interface Block {
	type: string;
	text?: string;
	name?: string;
	arguments?: unknown;
}

function text(content: unknown): string {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return (content as Block[])
		.map((b) =>
			b.type === "toolCall" ? `▶ ${b.name} ${JSON.stringify(b.arguments)}` : (b.text ?? ""),
		)
		.filter(Boolean)
		.join("\n");
}

/** One transcript JSONL entry → printable text. */
export function render(line: string): string {
	const entry = JSON.parse(line) as { type?: string; message?: { content?: unknown } };
	const body = text(entry.message?.content);
	if (entry.type === "toolResult") {
		const lines = body.split("\n");
		const more = lines.length - MAX_RESULT_LINES;
		return `  ${lines.slice(0, MAX_RESULT_LINES).join("\n  ")}${more > 0 ? `\n  … ${more} more lines` : ""}`;
	}
	return `${entry.type === "user" ? "» " : ""}${body}`;
}

function main(): void {
	const [output, ctl, ack] = process.argv.slice(2);
	if (!output || !ctl || !ack) throw new Error("usage: viewer.ts <output> <ctl> <ack>");
	tailLines(output, (l) => console.log(render(l)));
	tailLines(ack, (l) => {
		const a = JSON.parse(l) as { error?: string; done?: string };
		if (a.error) console.log(`! ${a.error}`);
		if (a.done) console.log(`── agent ${a.done} ──`);
	});
	console.log("type to steer, /stop to stop");
	createInterface({ input: process.stdin }).on("line", (l) => {
		const message = l.trim();
		if (!message) return;
		appendFileSync(
			ctl,
			`${JSON.stringify(message === "/stop" ? { type: "stop" } : { type: "steer", message })}\n`,
		);
	});
}

if (import.meta.url === `file://${process.argv[1]}`) main();
