---

name: memory
description: "Keeps long-term notes that outlive the session in the memory vault (memory_search, memory_read, memory_write, memory_archive, memory_sync). Use when starting non-trivial work or when the user refers to an earlier session (search for prior decisions and their reasons), after making a decision or finishing a piece of work, when stopping with work unfinished or handing it over (leave a handoff note for the next session), or when the user says \"remember\", \"note this\", \"keep this for next time\" or asks what was decided before. Read it even when the memory tools are not loaded: it says what to tell the user."
---

# Memory

Notes live in a git-backed Obsidian vault. Humans edit the same files, so treat every note as shared.

## Rules

- Search before you write (`memory_search`); update an existing note instead of adding a near-copy.
- Read before you update (`memory_read`). A write to a note you have not read, or that a human changed since, is refused.
- When a new note replaces an outdated one (a reversed decision), pass the old note's path in `supersedes` instead of editing or archiving it: the old note stays as history, ranked lower and not injected. If `memory_write` says a note may replace another, or that it looks like status, follow that hint.
- To update, call `memory_write` with the note's exact title and scope and the same type; a different title, scope or type creates a new note.
- One idea per note, titled so it can be found: "Deploy uses blue-green", not "Notes 3".
- Write when a decision is made or a piece of work is done, not only at the end of the session.
- Don't repeat what the repo already records (code, commit messages, README). Note the why, the surprise, the constraint.
- Never store secrets, tokens or credentials; write where they are kept instead. Writes that look like secrets are refused.
- Date facts that go stale ("as of 2025-03, the API limit is 100/min").
- Link related notes with `[[Note title]]`.

## Note types

- `rule`: how to work here. Pin it (`pin: true`) only if every session needs it.
- `decision`: what was chosen, the alternatives, the reason. Goes in `Decisions/` (project scope).
- `fact`, `lesson`, `reference`: things learned, mistakes to avoid, pointers.
- `log`: what happened in a session. Goes in `Log/` (project scope).
- `handoff`: unfinished work for the next session. Always project scope (goes in `Handoffs/`); open ones are listed at the start of every session. `status: open` until done, then set it to `done`.
- `overview`: one per project (`Overview.md`), a short orientation. Update it, don't add more. The note index between the `<!-- memory:index:* -->` markers is automatic, and when `memory.summary.model` is configured a background worker also refreshes the prose above it at session end. Don't hand-maintain that prose unless asked; if you do write it, `memory_read` first, then `memory_write` type `overview` with the marker block kept as is.

## Importance and tags

Optional on `memory_write`: `importance` 1-5 (omit for 3; 1 = fast-changing code specifics, 2 = short-lived task context, 3 = project decision or fact, 4 = durable convention or constraint, 5 = user preference repeated across sessions) up to 5 kebab-case `tags` (reuse tags that already exist; one content-type tag only if it clearly applies, then technology and domain; never pad), `extra_tags` (up to 10 synonyms or product names that help search find the note) and `lifecycle` (`draft|active|deprecated|archived`, metadata only). Omitting them on an update keeps the old values.

## Scope

Three tiers: `project` notes belong to the current repo; `user` notes are the user's preferences and apply everywhere; `global` notes are tool and environment facts that apply to every project. Notes outside the agent folder are the user's: search and read them (`scope: vault`), never write there. Retire notes with `memory_archive`; nothing is deleted. Notes are committed automatically (on a timer and at session end); call `memory_sync` only when the user asks to sync now.

## Setup

If memory tools are missing or the vault is not a git repo, tell the user to run `/memory-init`; setup is described in the package README.

The user can run `/memory status`, `/memory review` (approve or reject items consolidation could not decide), `/memory prune` and `/memory consolidate`; suggest `/memory review` when notes mention pending review items, and do not try to run these yourself.
