import { posix } from "node:path";

/** Code and inline code never count as links or footnotes. */
export const stripCode = (s: string) =>
	s.replace(/^(```|~~~)[\s\S]*?^\1.*$/gm, "").replace(/`[^`\n]*`/g, "");

export type LinkTarget = { rel: string } | { error: string; kind: "absolute" | "bad" };

/**
 * Where a link written in the wiki page `from` points: a wiki-relative path, or why it is not
 * allowed. Undefined for external URLs and in-page anchors, which are not wiki links.
 */
export function resolveLink(from: string, target: string): LinkTarget | undefined {
	if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("#")) return;
	if (target.startsWith("/"))
		return { kind: "absolute", error: `link ${target} is absolute; use a relative path` };
	let rel: string;
	try {
		rel = posix.normalize(
			posix.join(posix.dirname(from), decodeURIComponent(target.split("#")[0])),
		);
	} catch {
		return { kind: "bad", error: `link ${target} is malformed` };
	}
	if (rel === ".." || rel.startsWith("../"))
		return { kind: "bad", error: `link ${target} leaves the wiki` };
	return { rel };
}
