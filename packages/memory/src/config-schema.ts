import {
	decisionBlock,
	type Fragment,
	globalOnly,
	ModelRef,
	obj,
	posInt,
	providerBlock,
	record,
	scheduleProps,
} from "@rackrot/pi-core/config-schema";
import { DEFAULT_DECISION } from "@rackrot/pi-core/decision";
import { DEFAULT_EMBEDDING, DEFAULT_RERANKER } from "@rackrot/pi-core/retrieval";
import { Type } from "typebox";

const bool = (def: boolean, description: string) =>
	Type.Optional(Type.Boolean({ default: def, description }));
const unit = (def: number, description: string) =>
	Type.Optional(Type.Number({ minimum: 0, maximum: 1, default: def, description }));
const model = (description: string) => Type.Optional(Type.Union(ModelRef.anyOf, { description }));
const days = (description: string) =>
	record("^[1-9][0-9]*$", Type.Integer({ minimum: 1 }), description);

const summary = obj(
	{
		enabled: bool(true, "Rewrite each project's Overview prose at session end."),
		model: model(
			"`provider/model` that writes it. No default and no fallback: without one the summary worker is skipped, never run on the session's model.",
		),
		minChanges: posInt(
			"Notes added, updated or archived since the last summary before the worker runs.",
			3,
		),
		timeoutSeconds: posInt("Seconds one summary call may take.", 60),
	},
	"The Overview summary worker.",
);

const capture = obj(
	{
		enabled: bool(true, "Capture notes from the conversation in the background."),
		model: model("Falls back to `summary.model`; with neither, capture is skipped."),
		everyTurns: posInt("Run after this many finished agent runs (one per user message).", 10),
		maxNotes: posInt("Notes written per run, at most.", 3),
		mode: Type.Optional(
			Type.Union([Type.Literal("auto"), Type.Literal("stage")], {
				default: "auto",
				description: "`auto` writes notes; `stage` writes them to the project's Inbox/ for review.",
			}),
		),
		timeoutSeconds: posInt("Seconds one capture call may take.", 60),
	},
	"The background capture worker.",
);

const validate = obj(
	{
		enabled: bool(false, "Second pass over the review inbox by a separate model."),
		model: model(
			"No default and no fallback, not even to the consolidate model: the check must be independent.",
		),
		maxPerRun: posInt("Validator calls per project and run, at most.", 20),
		timeoutSeconds: posInt("Seconds one validator call may take.", 120),
	},
	"Second-opinion validation of review items.",
);

const consolidate = obj(
	{
		enabled: bool(false, "Allow scheduled consolidation (needs a model and the decision model)."),
		model: model(
			"Writes merged notes. Falls back to `summary.model`; with neither, duplicates are only listed for review.",
		),
		mode: Type.Optional(
			Type.Union([Type.Literal("auto"), Type.Literal("review")], {
				default: "auto",
				description:
					"`auto` applies verdicts above `autoThreshold`; `review` applies nothing and lists every verdict in Inbox/.",
			}),
		),
		...scheduleProps,
		minDays: Type.Optional(
			Type.Unknown({ deprecated: true, description: "Ignored; use `schedule`." }),
		),
		autoThreshold: unit(0.9, "Verdicts at or above this probability are applied automatically."),
		reviewThreshold: unit(
			0.6,
			"Verdicts from here up to `autoThreshold` are listed for review. Capped at `autoThreshold`.",
		),
		maxChanges: posInt("Cap on model-driven changes per run; unset means uncapped."),
		supersededDays: posInt("Days a superseded note stays before it is archived.", 30),
		logDays: posInt("Days of log notes kept before they are archived.", 90),
		logRetentionDays: posInt("Days archived log notes are kept before deletion.", 15),
		decay: Type.Optional(
			Type.Unsafe({
				...days("Days unused to importance points lost; the largest threshold reached applies."),
				default: { 7: 1, 30: 2, 90: 3, 180: 4 },
			}),
		),
		usage: Type.Optional(
			obj(
				{
					promoteSessions: posInt("Sessions that used a note within the window to promote it.", 3),
					promoteWindowDays: posInt("Window for promotion.", 7),
					tierUpProjects: posInt("Projects that used a project note to move it up a tier.", 2),
					tierUpWindowDays: posInt("Window for moving up a tier.", 30),
					tierDownDays: posInt("Days unused before a note is proposed for a lower tier.", 30),
				},
				"Promotion and tier moves from the usage log.",
			),
		),
		topic: Type.Optional(
			obj(
				{
					minNotes: posInt(
						"Small notes sharing a tag before they are merged into a topic note.",
						3,
					),
					maxChars: posInt("Longest topic note.", 4000),
					smallChars: posInt("A note at or under this length counts as small.", 400),
				},
				"Combining small notes that share a tag into one topic note.",
			),
		),
		lifecycle: Type.Optional(
			obj(
				{
					delete: bool(
						true,
						"Delete archived notes after their importance's number of days; the first batch needs your approval.",
					),
					deleteAfterDays: Type.Optional(
						Type.Unsafe({
							...days(
								"Days in the archive before deletion, by stored importance (1-5). Importances not listed are never deleted.",
							),
							default: { 1: 30, 2: 90, 3: 180 },
						}),
					),
				},
				"What happens to archived notes.",
			),
		),
		timeoutSeconds: posInt("Seconds one consolidation call may take.", 120),
		validate: Type.Optional(validate),
	},
	"Cleaning up agent notes: archive, supersede, promote, decay, tag, merge and queue for review.",
);

export const memorySchema: Fragment = {
	memory: obj(
		{
			root: Type.Optional(
				globalOnly(
					Type.String({
						description:
							"Git repo or Obsidian vault root; `~` is expanded. Required for memory to work.",
					}),
				),
			),
			agentDir: Type.Optional(
				globalOnly(
					Type.String({
						default: "Agent",
						description: "Folder under root where the agent may write: a plain relative path.",
					}),
				),
			),
			projects: Type.Optional(
				globalOnly(
					Type.String({
						default: "Projects",
						description: "Folder under agentDir holding one subfolder per project.",
					}),
				),
			),
			project: Type.Optional(
				Type.String({
					description: "Project slug, overriding the one derived from the git remote.",
				}),
			),
			autoInject: bool(true, "Inject the project Overview and matching notes into the prompt."),
			commitIntervalMinutes: Type.Optional(
				Type.Number({
					minimum: 0,
					default: 5,
					description: "Minutes between vault commits; 0 commits only at session end.",
				}),
			),
			push: Type.Optional(
				Type.Union([Type.Literal("session"), Type.Literal("never")], {
					default: "session",
					description: "`session` pushes at session end; `never` leaves pushing to you.",
				}),
			),
			injectBudgetChars: posInt("Most characters injected into the prompt.", 12000),
			summary: Type.Optional(summary),
			capture: Type.Optional(capture),
			consolidate: Type.Optional(consolidate),
			tags: Type.Optional(
				obj(
					{
						vocabulary: Type.Optional(
							Type.Array(Type.String(), {
								default: [],
								description:
									"Tags added to the built-in vocabulary the models prefer. Kebab-cased, at most 5 per note.",
							}),
						),
					},
					"Tag vocabulary.",
				),
			),
			embedding: Type.Optional(
				globalOnly(providerBlock("Overrides `retrieval.embedding` for memory", DEFAULT_EMBEDDING)),
			),
			reranker: Type.Optional(
				globalOnly(
					providerBlock(
						"Overrides `retrieval.reranker` for memory. Memory does not rerank unless one is configured",
						{
							provider: "none",
							model: DEFAULT_RERANKER.model,
						},
					),
				),
			),
			decision: Type.Optional(
				globalOnly(
					decisionBlock(DEFAULT_DECISION, {
						injectionThreshold: unit(
							0.7,
							"Blocking a write needs more certainty than advice does.",
						),
					}),
				),
			),
		},
		"The memory vault: where notes live, what is injected, and the background workers.",
	),
};
