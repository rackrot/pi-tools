import { type Fragment, obj, record } from "@rackrot/pi-core/config-schema";
import { Type } from "typebox";
import { ISOLATION_MODES, SETTINGS_KEY as OVERRIDES_KEY, THINKING_LEVELS } from "./config.ts";
import {
	DEFAULT_DENIED,
	LEVELS,
	SETTINGS_KEY as ORCHESTRATION_KEY,
	WORKFLOW_MODES,
} from "./orchestration/config.ts";

export const agentsSchema: Fragment = {
	[OVERRIDES_KEY]: record(
		"^.+$",
		obj(
			{
				model: Type.Optional(
					Type.Union([Type.String(), Type.Null()], {
						description:
							"Model for this agent type, e.g. `provider/model` or an alias. `null` removes `model` from the call.",
					}),
				),
				thinking: Type.Optional(
					Type.Union([...THINKING_LEVELS.map((t) => Type.Literal(t)), Type.Null()], {
						description:
							"Thinking level; `off` is not passed to workflows. `null` removes `thinking` from the call.",
					}),
				),
				maxTurns: Type.Optional(
					Type.Union([Type.Integer({ minimum: 1 }), Type.Null()], {
						description: "Turn cap per run. `null` removes `max_turns` from the call.",
					}),
				),
				isolated: Type.Optional(
					Type.Union([Type.Boolean(), Type.Null()], {
						description: "Run with no extension tools. `null` removes `isolated` from the call.",
					}),
				),
				isolation: Type.Optional(
					Type.Union([...ISOLATION_MODES.map((m) => Type.Literal(m)), Type.Null()], {
						description:
							"`worktree` runs in a temporary git worktree; `off` refuses one. `null` removes `isolation` from the call.",
					}),
				),
				lock: Type.Optional(
					Type.Boolean({
						description:
							"`true`: the configured fields override the caller's. `false`: they only fill what the caller left unset. Unset: the agent file decides.",
					}),
				),
			},
			"Tuning for one agent type. Unset fields leave pi-subagents' own behaviour.",
		),
		"Per-agent-type model, thinking, turn limit and isolation, matched case-insensitively. Project overrides global, field by field.",
	),
	[ORCHESTRATION_KEY]: obj(
		{
			level: Type.Optional(
				Type.Union(
					LEVELS.map((l) => Type.Literal(l)),
					{
						default: "off",
						description:
							"How strongly the main session is steered to delegate. `strict` also denies `deniedTools`.",
					},
				),
			),
			deniedTools: Type.Optional(
				Type.Array(Type.String(), {
					default: [...DEFAULT_DENIED],
					description:
						"Tools denied to the main session at `strict`. A later layer replaces the list; the delegation tools are never denied.",
				}),
			),
			workflows: Type.Optional(
				Type.Union(
					WORKFLOW_MODES.map((m) => Type.Literal(m)),
					{
						default: "suggest",
						description:
							"Lists the available workflows in the system prompt. `suggest`: offer a fitting workflow and run it once the user agrees. `auto`: the user has opted in, so run a fitting workflow without asking. `off`: no list. Independent of `level`.",
					},
				),
			),
		},
		"Orchestrator mode for the main session.",
	),
};
