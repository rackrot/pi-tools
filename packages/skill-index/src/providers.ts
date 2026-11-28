import { createDecider, type DecisionConfig } from "@rackrot/pi-core/decision";
import { TypeSafeClient } from "@typesafe-ai/sdk";

export interface Judge {
	/** Probability in 0..1 that each candidate is useful for the task. */
	judge(task: string, candidates: { name: string; description: string }[]): Promise<number[]>;
	close?(): Promise<void>;
}

/** @receptron/laya is an optional peer; the specifier is a variable so it is not resolved up front. */
const layaSpec = "@receptron/laya";

export function createJudge(cfg: DecisionConfig): Judge | undefined {
	const decider = createDecider(cfg, {
		typesafe: async () => ({ TypeSafeClient: TypeSafeClient as never }),
		laya: () => import(layaSpec),
	});
	if (!decider) return;
	return {
		async judge(task, candidates) {
			const probs = await decider.ask(
				{ task },
				Object.fromEntries(
					candidates.map((c, i) => [
						`c${i}`,
						{
							question: "Is this skill useful for completing the task in the state?",
							skill: { name: c.name, description: c.description },
						},
					]),
				),
			);
			return candidates.map((_, i) => probs[`c${i}`]);
		},
		close: () => decider.close?.() ?? Promise.resolve(),
	};
}
