import assert from "node:assert/strict";
import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { toSessionProvider } from "../src/provider.ts";

const provider = (baseUrl: string) =>
	toSessionProvider("bifrost", {
		baseUrl,
		apiKey: "$VK",
		api: "openai-completions",
		headers: { "x-bf-vk": "$VK" },
		models: [
			{
				id: "m",
				name: "m",
				reasoning: false,
				input: ["text"],
				cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
				contextWindow: 1000,
				maxTokens: 100,
			},
		],
	});

test("session headers come from the request's session id and never replace a set value", async () => {
	const seen: IncomingHttpHeaders[] = [];
	const server = createServer((req, res) => {
		seen.push(req.headers);
		res.writeHead(400, { "content-type": "application/json" }).end("{}");
	});
	await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
	try {
		const p = provider(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
		const [model] = p.getModels();
		if (!model) throw new Error("no model");
		const context = { messages: [{ role: "user", content: "hi", timestamp: 0 }] } as never;
		const send = async (method: "stream" | "streamSimple", options: object) => {
			const s = p[method](model, context, { apiKey: "k", maxRetries: 0, ...options });
			for await (const _ of s) {
				// drain: the stub answers 400
			}
		};
		await send("streamSimple", { sessionId: "s1" });
		await send("stream", { sessionId: "s2", headers: { "commandcode-session-id": "run-7" } });
		await send("streamSimple", {});
	} finally {
		server.close();
	}
	assert.deepEqual(
		seen.map((h) => [h["commandcode-session-id"], h["x-bf-session-id"]]),
		[
			["s1", "s1"],
			["run-7", "s2"],
			[undefined, undefined],
		],
	);
});

test("auth resolves the $VAR key and headers per request; an unset key means not configured", async () => {
	const resolve = (env: Record<string, string>) =>
		provider("https://g.example").auth.apiKey?.resolve({
			ctx: { env: async (name: string) => env[name] },
			signal: new AbortController().signal,
		} as never);
	assert.deepEqual((await resolve({ VK: "sk-1" }))?.auth, {
		apiKey: "sk-1",
		headers: { "x-bf-vk": "sk-1" },
	});
	assert.equal(await resolve({}), undefined);
});
