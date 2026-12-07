import { parse } from "shell-quote";

/** A tool the model should have used instead of bash, with the reason to send back. */
export type Nudge = { tool: "read" | "edit" | "write"; reason: string };

const use = (tool: Nudge["tool"], how: string): Nudge => ({
	tool,
	reason: `Use the ${tool} tool instead of bash for this: ${how}. If bash is really needed here, send the same command again.`,
});

/** `sed -n 'A,Bp'` / `'Np'` as a read window. */
function sedWindow(script: string): string | undefined {
	const m = /^(\d+)(?:,(\d+))?p$/.exec(script);
	if (!m) return undefined;
	const start = Number(m[1]);
	const end = Number(m[2] ?? m[1]);
	return `read({ path, offset: ${start}, limit: ${Math.max(end - start + 1, 1)} })`;
}

/**
 * Whether a bash command is a plain file read, one-file in-place edit or whole-file write that
 * the read, edit or write tool does better. Deliberately narrow: anything with a pipe, list,
 * glob, substitution or several files is left to bash, so a nudge is rarely wrong.
 */
export function classifyBash(command: string): Nudge | undefined {
	const heredoc =
		/^\s*(?:cat\s*>\s*(\S+)|tee\s+(\S+))\s*<<-?\s*(['"]?)\w+\3\s*(?:\n|$)/.exec(command) ??
		undefined;
	if (heredoc) return use("write", `write({ path: "${heredoc[1] ?? heredoc[2]}", content })`);

	let tokens = parse(command, (k) => `$${k}`);
	// The jj extension prefixes `export JJ_EDITOR=false ...; ` to bash commands.
	const semi = tokens.findIndex((t) => typeof t !== "string");
	if (semi > 0 && tokens[0] === "export" && (tokens[semi] as { op?: string }).op === ";")
		tokens = tokens.slice(semi + 1);

	const last = tokens.length - 1;
	const redirect =
		tokens.length >= 3 &&
		(tokens[last - 1] as { op?: string }).op === ">" &&
		typeof tokens[last] === "string" &&
		tokens.slice(0, last - 1).every((t) => typeof t === "string");
	if (redirect) {
		const words = tokens.slice(0, last - 1) as string[];
		if (words[0] === "echo" || words[0] === "printf")
			return use("write", `write({ path: "${tokens[last]}", content })`);
		return undefined;
	}
	if (!tokens.length || !tokens.every((t) => typeof t === "string")) return undefined;

	const [cmd, ...args] = tokens as string[];
	const flags = args.filter((a) => a.startsWith("-"));
	const files = args.filter((a) => !a.startsWith("-"));

	if (cmd === "cat" && files.length === 1 && flags.every((f) => f === "-n" || f === "-A"))
		return use("read", "read({ path })");
	if (cmd === "head" || cmd === "tail") {
		// An optional line count (`-n 20` or `-20`), then exactly one file; `tail -f` and the like fall through.
		const rest =
			args[0] === "-n" && /^\d+$/.test(args[1] ?? "")
				? args.slice(2)
				: /^-\d+$/.test(args[0] ?? "")
					? args.slice(1)
					: args;
		if (rest.length === 1 && !rest[0]?.startsWith("-"))
			return use("read", "read({ path, offset, limit })");
		return undefined;
	}
	if (cmd === "sed") {
		const inPlace = flags.some((f) => f === "-i" || f.startsWith("-i") || f === "--in-place");
		const rest = flags.filter((f) => !/^(-i.*|--in-place|-E|-r|-n)$/.test(f));
		if (rest.length) return undefined;
		if (inPlace && files.length === 2)
			return use("edit", "edit({ path, edits: [{ oldText, newText }] })");
		if (!inPlace && flags.includes("-n") && files.length === 2) {
			const how = sedWindow(files[0] as string);
			if (how) return use("read", how);
		}
	}
	return undefined;
}
