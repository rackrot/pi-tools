import type { Static, TSchema } from "typebox";
import { callModel, type ModelCallOptions, type ModelRef } from "./model-call.ts";
import { schemaErrors } from "./schema.ts";

export type Host = Parameters<typeof callModel>[0];

export interface StructuredOptions extends Omit<ModelCallOptions, "tool"> {
	/** Extra attempts after a reply that fails the schema; the model is shown its answer, the errors and the schema. */
	retries?: number;
}

export interface StructuredResult<T> {
	/** The first reply that conforms, or undefined once the attempts are used up. */
	value?: T;
	/** The last answer, valid or not: the value, else the JSON or text the model sent. For callers that still read leniently. */
	raw?: unknown;
	/** What was wrong with the last rejected reply. */
	errors: string[];
	attempts: number;
}

const SUBMIT = "submit";

/** The JSON object in a free-text reply, for models that ignore the tool. */
function jsonIn(text: string): unknown {
	const start = text.indexOf("{");
	const end = text.lastIndexOf("}");
	if (start < 0 || end < start) return undefined;
	try {
		return JSON.parse(text.slice(start, end + 1));
	} catch {}
}

/**
 * A completion whose answer must conform to `schema`. The schema goes to the model three ways: as a
 * `submit` tool with strict JSON-schema sampling preferred, in the system prompt (providers may
 * ignore the tool), and, on a retry, together with the model's rejected answer and the errors. The
 * answer is read from the tool call, else from JSON in the text.
 */
export async function structuredCall<S extends TSchema>(
	ctx: Host,
	ref: ModelRef,
	o: StructuredOptions,
	schema: S,
	description = "Submit your answer.",
): Promise<StructuredResult<Static<S>>> {
	const text = JSON.stringify(schema);
	const tool = {
		name: SUBMIT,
		description,
		parameters: schema,
		constrainedSampling: { type: "json_schema", strict: "prefer" } as const,
	};
	const system = `${o.system}\n\nAnswer by calling the \`${SUBMIT}\` tool. If you cannot call tools, reply with only a JSON object that matches this JSON Schema:\n${text}`;
	let prompt = o.prompt;
	let errors: string[] = [];
	let raw: unknown;
	const attempts = (o.retries ?? 2) + 1;
	for (let n = 1; n <= attempts; n++) {
		const reply = await callModel(ctx, ref, { ...o, system, prompt, tool });
		const value = reply.args ?? jsonIn(reply.text);
		raw = value ?? reply.text;
		errors = value === undefined ? ["/: no JSON answer found"] : schemaErrors(schema, value);
		if (!errors.length) return { value: value as Static<S>, errors, attempts: n };
		prompt = `${o.prompt}\n\nYour previous answer:\n${JSON.stringify(value ?? reply.text)}\n\nIt was rejected:\n${errors.map((e) => `- ${e}`).join("\n")}\n\nAnswer again with a corrected answer that matches the schema:\n${text}`;
	}
	return { raw, errors, attempts };
}

/**
 * A model as a text function: system and prompt in, text out. With a `schema` the model is asked for
 * JSON that matches it (see `structuredCall`); a reply that never matches comes back as sent, for the
 * caller's own checks.
 */
export const textCaller =
	(host: Host, ref: ModelRef, base: Pick<ModelCallOptions, "maxTokens" | "timeoutSeconds">) =>
	async (system: string, prompt: string, schema?: TSchema): Promise<string> => {
		const o = { system, prompt, ...base };
		if (!schema) return (await callModel(host, ref, o)).text;
		const r = await structuredCall(host, ref, o, schema);
		const answer = r.value ?? r.raw ?? "";
		return typeof answer === "string" ? answer : JSON.stringify(answer);
	};
