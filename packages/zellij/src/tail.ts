import { closeSync, existsSync, openSync, readSync, statSync } from "node:fs";

/** Polls `path` and calls `onLine` for each complete line appended after `offset`. Returns a stop function. */
export function tailLines(path: string, onLine: (line: string) => void, offset = 0): () => void {
	let pending = "";
	const poll = () => {
		if (!existsSync(path)) return;
		const size = statSync(path).size;
		if (size <= offset) return;
		const buf = Buffer.alloc(size - offset);
		const fd = openSync(path, "r");
		try {
			readSync(fd, buf, 0, buf.length, offset);
		} finally {
			closeSync(fd);
		}
		offset = size;
		const lines = (pending + buf.toString("utf8")).split("\n");
		pending = lines.pop() ?? "";
		for (const line of lines) if (line) onLine(line);
	};
	const timer = setInterval(poll, 250);
	poll();
	return () => clearInterval(timer);
}
