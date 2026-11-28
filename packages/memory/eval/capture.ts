/**
 * Runs the capture prompt over labelled transcripts against any OpenAI-style chat endpoint and
 * reports which cases kept what they should and invented nothing they should not.
 *
 *   node eval/capture.ts --base-url https://openrouter.ai/api/v1 --model <id> --api-key-env KEY
 */
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { CAPTURE_SYSTEM, capturePrompt, parseProposals } from "../src/capture.ts";
import { transcriptOf } from "../src/digest.ts";

const { values: a } = parseArgs({
	options: {
		"base-url": { type: "string" },
		model: { type: "string" },
		"api-key-env": { type: "string" },
		max: { type: "string", default: "3" },
	},
});
if (!a["base-url"] || !a.model) throw new Error("--base-url and --model are required");
const key = a["api-key-env"] ? process.env[a["api-key-env"]] : undefined;
const max = Number(a.max);

interface Case {
	id: string;
	hard: boolean;
	existing: string[];
	transcript: [string, string][];
	expect: { min?: number; max?: number; match?: string[]; supersedes?: string; forbid?: string[] };
}
const cases = JSON.parse(
	readFileSync(new URL("./capture.json", import.meta.url), "utf8"),
) as Case[];

async function chat(system: string, prompt: string): Promise<string> {
	const res = await fetch(`${a["base-url"]?.replace(/\/+$/, "")}/chat/completions`, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			...(key ? { authorization: `Bearer ${key}` } : {}),
		},
		body: JSON.stringify({
			model: a.model,
			temperature: 0,
			messages: [
				{ role: "system", content: system },
				{ role: "user", content: prompt },
			],
		}),
		signal: AbortSignal.timeout(90_000),
	});
	if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
	const j = (await res.json()) as { choices: { message: { content: string } }[] };
	return j.choices[0].message.content;
}

let pass = 0;
let hardPass = 0;
let hardTotal = 0;
for (const c of cases) {
	const entries = c.transcript.map(([role, content], i) => ({
		id: String(i),
		type: "message",
		message: { role, content },
	}));
	let notes: ReturnType<typeof parseProposals> = [];
	let problem = "";
	try {
		const reply = await chat(
			CAPTURE_SYSTEM(max),
			capturePrompt(c.existing, transcriptOf(entries).text),
		);
		notes = parseProposals(reply, max);
	} catch (e) {
		problem = (e as Error).message.slice(0, 120);
	}
	const text = notes.map((n) => `${n.title} ${n.body}`).join("\n");
	const fails: string[] = [];
	if (problem) fails.push(`call failed: ${problem}`);
	if (c.expect.min !== undefined && notes.length < c.expect.min)
		fails.push(`wanted >= ${c.expect.min}, got ${notes.length}`);
	if (c.expect.max !== undefined && notes.length > c.expect.max)
		fails.push(
			`wanted <= ${c.expect.max}, got ${notes.length}: ${notes.map((n) => n.title).join("; ")}`,
		);
	for (const m of c.expect.match ?? [])
		if (!new RegExp(m, "i").test(text)) fails.push(`missing /${m}/`);
	for (const f of c.expect.forbid ?? [])
		if (new RegExp(f, "i").test(text)) fails.push(`contains /${f}/`);
	if (c.expect.supersedes && !notes.some((n) => n.supersedes === c.expect.supersedes))
		fails.push("did not supersede the old note");
	if (!fails.length) pass++;
	if (c.hard) {
		hardTotal++;
		if (!fails.length) hardPass++;
	}
	console.log(
		`${fails.length ? "FAIL" : "ok  "} ${c.hard ? "[hard] " : ""}${c.id}${fails.length ? `: ${fails.join("; ")}` : ""}`,
	);
}
console.log(`\n${pass}/${cases.length} passed; hard ${hardPass}/${hardTotal}`);
