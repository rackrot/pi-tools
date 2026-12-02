import { linkSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { hashText } from "./frontmatter.ts";

let seq = 0;
const tmpFor = (abs: string) => `${abs}.pi-memory-${process.pid}-${seq++}.tmp`;

/**
 * Writes `text` so another process never reads half a note, and so concurrent sessions cannot
 * silently overwrite each other. `expect` is the content hash the caller based its edit on:
 * `null` means the file must not exist yet (an exclusive create), a hash means it must still hold
 * that content, and `undefined` skips the check (derived files such as the Overview index).
 * Throws "exists" or "changed" errors for the caller to turn into advice.
 */
export function writeAtomic(abs: string, text: string, expect?: string | null) {
	const tmp = tmpFor(abs);
	writeFileSync(tmp, text);
	try {
		if (expect === null) {
			try {
				linkSync(tmp, abs);
			} catch (e) {
				if ((e as NodeJS.ErrnoException).code === "EEXIST")
					throw new Error("exists: another session created this note first");
				throw e;
			}
			return;
		}
		if (expect !== undefined && hashText(readFileSync(abs, "utf8")) !== expect)
			throw new Error("changed: the note was edited by another session or a human while writing");
		renameSync(tmp, abs);
	} finally {
		try {
			unlinkSync(tmp);
		} catch {}
	}
}
