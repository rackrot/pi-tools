import { execFile } from "node:child_process";
import { appendFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { tailLines } from "./tail.ts";

const run = promisify(execFile);
const VIEWER = fileURLToPath(new URL("./viewer.ts", import.meta.url));
const MAX_PANES = 4;
const LINGER_MS = 10_000;
const RPC_TIMEOUT_MS = 10_000;
// `new-pane` prints the pane id, `close-pane --pane-id`, --stacked and --no-focus need 0.46.
const MIN_ZELLIJ = [0, 46];
const MANAGER_KEY = Symbol.for("pi-subagents:manager");

interface Info {
	id: string;
}
interface Pane {
	paneId: string;
	ack: string;
	stopTail: () => void;
}
type Registry = { getRecord(id: string): { outputFile?: string } | undefined };

async function zellijOk(): Promise<boolean> {
	try {
		const { stdout } = await run("zellij", ["--version"]);
		const v = /(\d+)\.(\d+)/.exec(stdout)?.slice(1).map(Number) ?? [];
		return v[0] > MIN_ZELLIJ[0] || (v[0] === MIN_ZELLIJ[0] && v[1] >= MIN_ZELLIJ[1]);
	} catch {
		return false;
	}
}

export default function (pi: ExtensionAPI): void {
	if (!process.env.ZELLIJ) return;
	const panes = new Map<string, Pane>();
	const seen = new Set<string>();
	const finished = new Set<string>();
	let supported: Promise<boolean> | undefined;

	/** Request/reply over the in-process subagents bus. Rejects with the handler's error. */
	const rpc = (channel: string, payload: object): Promise<void> =>
		new Promise((resolve, reject) => {
			const requestId = Math.random().toString(36).slice(2);
			const timer = setTimeout(() => reject(new Error(`${channel} timed out`)), RPC_TIMEOUT_MS);
			const off = pi.events.on(`${channel}:reply:${requestId}`, (raw) => {
				clearTimeout(timer);
				off();
				const r = raw as { success: boolean; error?: string };
				if (r.success) resolve();
				else reject(new Error(r.error));
			});
			pi.events.emit(channel, { requestId, ...payload });
		});

	/** The transcript path is set just after `created`, so wait for it briefly. */
	async function outputFile(id: string): Promise<string | undefined> {
		const registry = (globalThis as Record<symbol, unknown>)[MANAGER_KEY] as Registry | undefined;
		for (let i = 0; i < 40; i++) {
			const record = registry?.getRecord(id);
			if (!record) return undefined; // nested/workflow agent, or registry gone
			if (record.outputFile) return record.outputFile;
			await new Promise((r) => setTimeout(r, 50));
		}
		return undefined;
	}

	async function open(id: string): Promise<void> {
		if (panes.size >= MAX_PANES || !(await (supported ??= zellijOk()))) return;
		const output = await outputFile(id);
		if (!output) return;
		const ctl = output.replace(/\.output$/, ".ctl");
		const ack = output.replace(/\.output$/, ".ack");
		writeFileSync(ctl, "");
		writeFileSync(ack, "");
		const { stdout } = await run("zellij", [
			"action",
			"new-pane",
			"--stacked",
			"--no-focus",
			"--near-current-pane",
			"--close-on-exit",
			"--name",
			`subagent ${id}`,
			"--",
			process.execPath,
			VIEWER,
			output,
			ctl,
			ack,
		]);
		const reportError = (e: unknown) =>
			appendFileSync(ack, `${JSON.stringify({ error: (e as Error).message })}\n`);
		const stopTail = tailLines(ctl, (line) => {
			const cmd = JSON.parse(line) as { type: string; message?: string };
			const call =
				cmd.type === "stop"
					? rpc("subagents:rpc:stop", { agentId: id })
					: rpc("subagents:rpc:steer", { agentId: id, message: cmd.message });
			call.catch(reportError);
		});
		panes.set(id, { paneId: stdout.trim(), ack, stopTail });
		// The agent can finish while the pane is still being opened.
		if (finished.has(id)) finish(id, "finished");
	}

	async function close(id: string): Promise<void> {
		const pane = panes.get(id);
		if (!pane) return;
		panes.delete(id);
		pane.stopTail();
		// The user may have closed the pane already.
		await run("zellij", ["action", "close-pane", "--pane-id", pane.paneId]).catch(() => {});
	}

	/** Marks the agent done in its pane and closes the pane after a linger. */
	function finish(id: string, status: string): void {
		const pane = panes.get(id);
		if (!pane) return;
		appendFileSync(pane.ack, `${JSON.stringify({ done: status })}\n`);
		setTimeout(() => close(id), LINGER_MS);
	}

	pi.events.on("subagents:created", (raw) => {
		const { id } = raw as Info;
		if (seen.has(id)) return;
		seen.add(id);
		open(id).catch(() => {});
	});
	for (const [event, status] of [
		["subagents:completed", "completed"],
		["subagents:failed", "failed"],
	] as const) {
		pi.events.on(event, (raw) => {
			const { id } = raw as Info;
			finished.add(id);
			finish(id, status);
		});
	}
	pi.on("session_shutdown", async () => {
		await Promise.all([...panes.keys()].map(close));
	});
}
