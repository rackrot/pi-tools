/** Most nested AGENTS.md files one run may add, so a large monorepo is not buried in them. */
export const MAX_NESTED = 10;

const PROMPT = `Run a deep init of this repository's agent documentation. Work from evidence in the repo; do not invent commands, versions or rules, and mark anything you cannot verify as UNCONFIRMED. If the manage-agents-md skill is available, load it and follow it. Do not commit.

1. Read first: the existing AGENTS.md, CLAUDE.md and README, the package manifests, build/test/CI config, and enough source to understand the layout.
2. AGENTS.md (repo root): create or update. Keep it a concise map: purpose, where to look, verified build/test/lint commands, non-obvious shared rules, and links to the files below. Preserve human-written rules and wording; change only what is wrong or missing.
3. ARCHITECTURE.md (repo root): create or update. The components, how they interact, the data flow, and the key design decisions, each backed by file:line evidence. If it exists, edit only what is wrong or missing.
4. STRUCTURE.md (repo root): create or update. An annotated directory map: what lives where, and where new code of each kind goes. It must match the actual tree.
5. Nested AGENTS.md: review the directories and add one only where a subtree materially differs from the root in conventions, commands or safety rules (for example a package with its own build or test setup). Update existing ones; never duplicate the root. Add at most ${MAX_NESTED}; list any directory you skipped for that reason. Link each from the root AGENTS.md.
6. Verify: re-read every changed file, check that each link and path resolves, and run documented commands only when they are safe. Finish with the changed files, what you verified, and the open UNCONFIRMED items.`;

/** The message /init-deep sends; extra text after the command narrows or steers the run. */
export const initDeepPrompt = (focus: string) =>
	focus ? `${PROMPT}\n\nAdditional instructions from the user: ${focus}` : PROMPT;
