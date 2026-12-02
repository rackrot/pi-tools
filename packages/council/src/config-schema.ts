import { type Fragment, ModelRef, obj, record, Thinking } from "@rackrot/pi-core/config-schema";
import { Type } from "typebox";

const TIMEOUT = 300;
const model = (description: string) => Type.Optional(Type.Union(ModelRef.anyOf, { description }));
const chain = (description: string) =>
	Type.Optional(
		Type.Union([...ModelRef.anyOf, Type.Array(Type.Union(ModelRef.anyOf), { minItems: 1 })], {
			description: `${description} A single model, or an array tried in order: the next is used when one fails.`,
		}),
	);
const thinking = (description: string) =>
	Type.Optional(Type.Union(Thinking.anyOf, { description }));
const prompt = (description: string) => Type.Optional(Type.String({ description }));
const tokens = Type.Optional(
	Type.Number({ exclusiveMinimum: 0, description: "Output token cap." }),
);
const timeout = Type.Optional(
	Type.Number({ exclusiveMinimum: 0, default: TIMEOUT, description: "Seconds one call may take." }),
);

const councillor = obj(
	{
		model: chain("The councillor's model."),
		thinking: thinking("Thinking level for entries that do not set their own."),
		prompt: prompt("Role guidance appended to this councillor's system prompt."),
	},
	"One councillor. Ignored when it has no valid model.",
);

const preset = obj(
	{
		useWhen: prompt("When the agent should pick this preset; shown in the tool description."),
		councillors: Type.Optional(
			record("^.+$", councillor, "Councillors by name; they run in parallel."),
		),
	},
	"A named set of councillors.",
);

export const councilSchema: Fragment = {
	council: obj(
		{
			maxFileBytes: Type.Optional(
				Type.Number({
					exclusiveMinimum: 0,
					default: 100_000,
					description: "Per-file cap when `files` are embedded in a question.",
				}),
			),
			secondOpinion: Type.Optional(
				obj(
					{
						enabled: Type.Optional(
							Type.Boolean({ default: true, description: "Register the `second_opinion` tool." }),
						),
						model: model("Default model. Unset uses the session's current model."),
						thinking: thinking("Thinking level for the default model."),
						models: Type.Optional(
							Type.Array(
								obj(
									{
										id: prompt("Name the agent passes as `model`; defaults to the model string."),
										model: Type.Optional(
											Type.String({ pattern: "^[^/\\s]+/\\S+$", description: "`provider/model`." }),
										),
										thinking: thinking("Thinking level."),
										useWhen: prompt("When the agent should pick this model over the default."),
									},
									"One model the agent can ask.",
								),
								{ description: "Models the agent may choose instead of the default." },
							),
						),
						systemPrompt: prompt("Replaces the reviewer's system prompt."),
						maxTokens: tokens,
						timeoutSeconds: timeout,
					},
					"The `second_opinion` tool: one model critiques a plan or diff.",
				),
			),
			council: Type.Optional(
				obj(
					{
						enabled: Type.Optional(
							Type.Boolean({ default: true, description: "Register the `council` tool." }),
						),
						defaultPreset: Type.Optional(
							Type.String({
								default: "default",
								description: "Preset used when the agent names none.",
							}),
						),
						presets: Type.Optional(record("^.+$", preset, "Presets by name.")),
						synthesizer: Type.Optional(
							obj(
								{
									enabled: Type.Optional(
										Type.Boolean({
											default: true,
											description:
												"`false` returns the raw councillor answers for the calling agent to synthesize.",
										}),
									),
									model: chain("The synthesizer's model."),
									thinking: thinking("Thinking level for entries that do not set their own."),
									prompt: prompt("Replaces the synthesizer's system prompt."),
								},
								"Merges the councillors' answers into one list of issues.",
							),
						),
						councillorPrompt: prompt("Replaces the councillors' shared system prompt."),
						maxTokens: tokens,
						timeoutSeconds: timeout,
					},
					"The `council` tool: several models review in parallel, one synthesizes.",
				),
			),
		},
		"Second opinions and councils from other models.",
	),
};
