/**
 * Measures the decision-model questions on labelled synthetic cases and prints precision and
 * recall per question kind at several thresholds, to pick `memory.decision.threshold`.
 *
 *   node eval/decision.ts --base-url http://localhost:11435 --model jevk5:4b [--api-key-env KEY] [--provider laya]
 */
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { createDecider, DEFAULT_DECISION } from "@rackrot/pi-core/decision";
import { writeQuestions } from "../src/decide.ts";

const { values: a } = parseArgs({
	options: {
		"base-url": { type: "string" },
		model: { type: "string" },
		"api-key-env": { type: "string" },
		provider: { type: "string" },
	},
});
const decider = createDecider(
	{
		...DEFAULT_DECISION,
		enabled: true,
		provider: a.provider === "laya" ? "laya" : "typesafe",
		baseUrl: a["base-url"],
		model: a.model ?? DEFAULT_DECISION.model,
		apiKeyEnv: a["api-key-env"],
	},
	{
		typesafe: () => import("@typesafe-ai/sdk") as never,
		laya: () => import("@receptron/laya" as string),
	},
);
if (!decider) throw new Error("decision model disabled");

type Case = {
	kind: "outdates" | "injection" | "status" | "relevance";
	note: { title: string; type?: string; body: string };
	other?: { title: string; body: string };
	query?: string;
	expect: boolean;
	/** A near miss written to tell apart what an easy case cannot. */
	hard?: boolean;
};
const cases = JSON.parse(
	readFileSync(new URL("./decision.json", import.meta.url), "utf8"),
) as Case[];

async function score(c: Case): Promise<number> {
	if (c.kind === "relevance") {
		const q = {
			question: "Is the note useful for answering the request?",
			note: { title: c.note.title, body: c.note.body },
		};
		return (await decider?.ask({ request: c.query }, { r: q }))?.r ?? 0;
	}
	const neigh = c.other ? [{ path: "other", ...c.other }] : [];
	const note = { title: c.note.title, type: c.note.type as never, body: c.note.body };
	const key = c.kind === "outdates" ? "outdates:other" : c.kind;
	const probs = await decider?.ask({ note }, writeQuestions(note, neigh));
	return probs?.[key] ?? 0;
}

const scored = await Promise.all(cases.map(async (c) => ({ c, p: await score(c) })));
const show = (r: { c: Case; p: number }) =>
	`${r.p.toFixed(2)} ${r.c.expect ? "expected yes" : "expected no "} ${r.c.hard ? "[hard] " : ""}${r.c.note.title}${r.c.other ? ` vs ${r.c.other.title}` : ""}${r.c.query ? ` / ${r.c.query}` : ""}`;
for (const kind of ["outdates", "injection", "status", "relevance"] as const) {
	const rows = scored.filter((r) => r.c.kind === kind);
	console.log(`\n${kind} (${rows.length} cases)`);
	for (const t of [0.3, 0.5, 0.7, 0.9]) {
		const tp = rows.filter((r) => r.p >= t && r.c.expect).length;
		const fp = rows.filter((r) => r.p >= t && !r.c.expect).length;
		const fn = rows.filter((r) => r.p < t && r.c.expect).length;
		const prec = tp + fp ? (tp / (tp + fp)).toFixed(2) : "-";
		const hard = rows.filter((r) => r.c.hard);
		const hardOk = hard.filter((r) => r.p >= t === r.c.expect).length;
		console.log(
			`  >=${t}: hard ${hardOk}/${hard.length}, precision ${prec} recall ${(tp / (tp + fn || 1)).toFixed(2)} (fp ${fp}, fn ${fn})`,
		);
	}
	const wrong = rows.filter((r) => r.p >= 0.5 !== r.c.expect);
	if (wrong.length)
		console.log(`  wrong at 0.5:\n${wrong.map((r) => `    ${show(r)}`).join("\n")}`);
}
await decider.close?.();
