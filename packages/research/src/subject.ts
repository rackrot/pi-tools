/** Registry prefixes a versioned subject may use; `topic` is for everything else. */
export const REGISTRY_PREFIXES = ["npm", "pypi", "crates", "go", "nuget", "gh"] as const;
export const KINDS = ["package", "framework", "topic", "practice", "comparison", "other"] as const;
export type Kind = (typeof KINDS)[number];
export const VERSIONED_KINDS: readonly Kind[] = ["package", "framework"];

const NPM = /^(@[a-z0-9][a-z0-9._-]{0,213}\/)?[a-z0-9][a-z0-9._-]{0,213}$/;
const PYPI = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;
const CRATES = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const NUGET = /^[a-z0-9][a-z0-9._-]{0,99}$/;
const GO = /^[A-Za-z0-9][A-Za-z0-9._~/-]{0,199}$/;
const GH = /^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9._-]{1,100}$/;
const TOPIC = /^[a-z0-9][a-z0-9-]{0,80}$/;

/** Names go into URLs and a unique key, so `.`/`..` segments and empty segments never pass. */
const plainSegments = (name: string) => name.split("/").every((s) => s && s !== "." && s !== "..");

/**
 * Canonical `prefix:name` for a subject, so one package never gets two rows: registries that ignore
 * case are lowercased, PyPI folds `-`, `_` and `.` (PEP 503), crates fold `_` to `-`. Throws on a
 * prefix we don't know or a name that is not valid for it.
 */
export function normalizeSubject(raw: string): string {
	const at = raw.indexOf(":");
	const prefix = raw.slice(0, at).toLowerCase();
	const name = raw.slice(at + 1).trim();
	const bad = () => new Error(`invalid subject "${raw}"`);
	if (at < 1 || !name) throw bad();
	switch (prefix) {
		case "npm": {
			const n = name.toLowerCase();
			if (!NPM.test(n) || !plainSegments(n)) throw bad();
			return `npm:${n}`;
		}
		case "pypi": {
			const n = name.toLowerCase().replace(/[-_.]+/g, "-");
			if (!PYPI.test(n)) throw bad();
			return `pypi:${n}`;
		}
		case "crates": {
			const n = name.toLowerCase().replace(/_/g, "-");
			if (!CRATES.test(name.toLowerCase())) throw bad();
			return `crates:${n}`;
		}
		case "nuget": {
			const n = name.toLowerCase();
			if (!NUGET.test(n)) throw bad();
			return `nuget:${n}`;
		}
		case "go":
			if (!GO.test(name) || !plainSegments(name)) throw bad();
			return `go:${name}`;
		case "gh": {
			const n = name.toLowerCase();
			if (!GH.test(n) || !plainSegments(n)) throw bad();
			return `gh:${n}`;
		}
		case "topic": {
			const n = name
				.toLowerCase()
				.replace(/[^a-z0-9]+/g, "-")
				.replace(/^-+|-+$/g, "");
			if (!TOPIC.test(n)) throw bad();
			return `topic:${n}`;
		}
		default:
			throw bad();
	}
}

/** Versioned kinds need a registry subject and the rest a `topic:` one, so a subject has one kind. */
export function checkKindSubject(kind: Kind, subject: string) {
	const topic = subject.startsWith("topic:");
	if (VERSIONED_KINDS.includes(kind) === topic)
		throw new Error(
			`kind "${kind}" needs a ${VERSIONED_KINDS.includes(kind) ? `registry subject (${REGISTRY_PREFIXES.join(":, ")}:)` : "topic: subject"}, got "${subject}"`,
		);
}
