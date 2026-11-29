import { spawn } from "node:child_process";

export interface Backend {
	baseUrl?: string;
	model: string;
	apiKeyEnv?: string;
	/** Use the local `pi` CLI and its logins instead of an HTTP endpoint (a model like anthropic/claude-haiku-5-5). */
	pi?: boolean;
}

/** One tool-less completion from an OpenAI-style endpoint, or from `pi -p` when `pi` is set. */
export async function chat(b: Backend, system: string, prompt: string): Promise<string> {
	if (b.pi) {
		const args = [
			"-p",
			"--no-session",
			"-ne",
			"-nt",
			"-ns",
			"-nc",
			"--model",
			b.model,
			"--system-prompt",
			system,
		];
		return await new Promise((resolve, reject) => {
			const child = spawn("pi", args, { stdio: ["pipe", "pipe", "ignore"] });
			let out = "";
			child.stdout.on("data", (d) => {
				out += d;
			});
			child.on("error", reject);
			child.on("close", (code) =>
				code === 0 ? resolve(out) : reject(new Error(`pi exited ${code}`)),
			);
			child.stdin.end(prompt);
		});
	}
	const key = b.apiKeyEnv ? process.env[b.apiKeyEnv] : undefined;
	const res = await fetch(`${b.baseUrl?.replace(/\/+$/, "")}/chat/completions`, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			...(key ? { authorization: `Bearer ${key}` } : {}),
		},
		body: JSON.stringify({
			model: b.model,
			temperature: 0,
			messages: [
				{ role: "system", content: system },
				{ role: "user", content: prompt },
			],
		}),
		signal: AbortSignal.timeout(90_000),
	});
	if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
	return ((await res.json()) as { choices: { message: { content: string } }[] }).choices[0].message
		.content;
}
