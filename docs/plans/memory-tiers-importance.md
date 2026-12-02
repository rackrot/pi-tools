# pi-memory: tiers, importance, usage-driven lifecycle, tags, /memory command

Approved plan. Package: `packages/memory`. Ships as **2.0.0** (C2 is a breaking layout change: use a `feat(memory)!:` commit with a `BREAKING CHANGE:` footer).

## Status

- Done: C1 (25c4db0), C2 (2a2a119), C3 (4511063), C4 (70c6093), C5 (ef994fb), C6 (f636371), C7 (ee896dd)
- Also done: C8 (9c1429d), C9 (fe7a464), C10+C11 (bbdf620), smoke-run fixes (8e7b010)
- Final review fixes (76d5e09); alias support in callModel (2d7a23e, separate change)
- Left: nothing planned. Not pushed.

## Outcome

- Three tiers: `Agent/Global/` (tools/environment facts), `Agent/User/` (user preferences), `Agent/Projects/<slug>/` (project). Root-level agent notes are migrated automatically on first run.
- Notes carry `importance` (1–5, missing = 3) and `tags` (≤3, kebab-case) frontmatter.
- Usage (reads, search hits, capture-reported "applied" memories) drives importance up/down; effective importance drives archive/delete.
- Consolidation runs on `manual | weekly | monthly` schedule; scheduled runs are incremental, first run of each month and `--full` review everything; small same-tag notes fold into topic notes.
- `/memory <sub>` runs every maintenance step manually; `/memory review` walks the review inbox interactively.

## Rules (defaults; all configurable under `memory.consolidate.*`)

- **Use kinds**: `read` weight 1, `search` hit 0.25, `cited` 1 (capture LLM returns paths it applied). Injection alone is not use.
- **Usage storage**: per-host append-only `Agent/.usage/<host>.jsonl` in the vault (`{ts, path, project, session, kind}`), committed by normal sync, compacted to 180 days by consolidation. All machines' files are read together. (Not pi-core's telemetry usage log — that is local-only.)
- **Effective importance** (computed at run time, never written) = stored importance − decay. Decay table by days since last use (fallback: max(`updated`, mtime)): `{7:-1, 30:-2, 90:-3, 180:-4}`. Floors: stored 5 and pinned never below 4. Handoffs and Overview exempt.
- **Promotion/demotion (written to frontmatter)**: used in ≥3 sessions within 7 days → stored importance +1. Used from ≥2 projects within 30 days → tier up (project → User/Global). User note used in only one project for 30 days → tier down to that project.
- **Re-score policy**: ±1 importance change auto-applies above `autoThreshold`; reaching/crossing 4 → review; every tier move → review; existing `autoBlock` (`consolidate.ts:255-260`) still applies.
- **Lifecycle**: archive when effective importance < 1 (stored 4 → review instead; stored 5 never). Delete from `Agent/archive/` after time in archive by stored importance: 1→30d, 2→90d, 3→180d, 4/5 never. The first run that would delete anything sends all deletions to review once (state flag), afterwards automatic.
- **Topic merges**: cluster = same tier+project, shared tag, ≥3 candidates; candidate = body <400 chars or effective importance ≤2. LLM writes one sectioned note with `topic: <tag>` frontmatter; originals superseded; later runs fold new candidates into the existing topic note. Merged importance = max of sources. Auto-apply above `autoThreshold` only when all sources are project-tier, importance ≤3, none is a rule; otherwise review. Topic note >4000 chars → review.
- **Tags**: existing vault tags offered to the LLM first; new tags normalised to kebab-case, max 3. Consolidation backfills untagged notes and merges near-duplicate tags (auto-applied).
- **User/Global writes from capture** always go to the inbox (staged).
- **Injection order**: Overview → open handoffs → User notes with effective importance ≥4 (desc) → other pinned notes. Budget unchanged (`injectBudgetChars`).
- **Schedule**: `memory.consolidate.schedule` (`manual` default) replaces `minDays`. Due-check at session start and end spawns detached `pi-memory consolidate --all --scheduled`. `pi-memory timer install|remove` writes systemd user `pi-memory.service` + `pi-memory.timer` (`OnCalendar` weekly/monthly, `Persistent=true`). Incremental = notes changed or used since `lastRun` + their tag clusters; decay/lifecycle pass always covers all notes (no model). Full = first run in a calendar month, or `--full`. `state.json` records `lastRun`, `lastFull`.
- **Importance scale** (one constant in `note.ts`, reused by tool description, capture prompt, judge prompt): 1 = specifics of code that changes often (paths, function names, line numbers); 2 = short-lived task context; 3 = project decision/fact (default); 4 = durable convention or constraint; 5 = user preference stated repeatedly across sessions/repos.

## Slices (serial, one commit each, conventional commit messages)

- **C1 Tier model**: `Scope = project|user|global` (search also `vault|all`), one `tierDir()`, tier-aware `accepts()` (`tools.ts:41,120-129`), `memory_write` accepts `scope: user`, `inject.ts` reads tier folders. 2.x still reads root-level agent notes as Global (fallback for un-migrated/old clients). Files: `vault.ts`, `tools.ts`, `config.ts`, `inject.ts`.
- **C2 Auto-migration**: new `migrate.ts`; on session start (and `pi-memory migrate`) take the lease (`Agent/.consolidate/lease.json`), check `layoutVersion` in `Agent/.consolidate/state.json`; move root-level agent notes into `User/` or `Global/` by decision-model classification (p≥0.9), else `Global/` plus an inbox "re-tier?" item. One git commit `migrate memory layout v2`. Idempotent. Breaking-change commit.
- **C3 Metadata**: `importance` + `tags` frontmatter, `importance(fm)` → 3 when missing/invalid, tag normaliser, shared scale constant. `memory_write` gains `importance?`, `tags?`. Capture prompt returns tier, importance, tags; User/Global captures staged. `index-db` gains a `tags` column via the first `user_version` migration (`index-db.ts:56-67`). Files: `note.ts`, `tools.ts`, `capture.ts`, `index-db.ts`.
- **C4 Usage recording**: new `usage.ts` (append/read/compact per-host jsonl); hooks in `memory_read`, `memory_search`; capture output gains `used: [paths]`. Files: `usage.ts`, `tools.ts`, `capture.ts`.
- **C5 Injection by importance**: order above. File: `inject.ts`.
- **C6 Consolidation over tiers + schedule**: `consolidateProject` → `consolidateScope(dir)`; run covers projects then Global then User under the same lease; schedule + incremental/full + `--full` + `--scheduled`; `timer install|remove`; state fields. Files: `consolidate.ts`, `cli.ts`, `config.ts`, `index.ts`.
- **C7 Decay + lifecycle**: effective importance, archive and delete rules, first-delete review gate, usage-log compaction. File: `consolidate.ts` (`deterministic`).
- **C8 Usage promotion/demotion**: importance ±1 and tier moves per rules and re-score policy. File: `consolidate.ts`.
- **C9 Tags + topic merges**: tag backfill/normalise/near-dup merge; topic merges reusing merge code (`consolidate.ts:284-328`). File: `consolidate.ts`.
- **C10 `/memory` command**: new `commands.ts`; subs `consolidate [--dry-run] [--all] [--full]`, `review`, `prune`, `sync`, `reindex`, `capture`, `status` (counts by tier/importance, next-to-archive), `migrate`, `timer`, `init`, `summarize`; `getArgumentCompletions` (exists in pi 1.7.0 `RegisteredCommand`); in-process, takes the lease, refuses cleanly when held; keep `/memory-init`, `/memory-summarize` as aliases (`index.ts:382,587`).
- **C11 `/memory review`**: parse inbox marks (`consolidate.ts:152`), `ctx.ui.select` approve/reject/skip per item, reuse existing apply/drop code.
- Docs: update `README.md` and `skills/memory/SKILL.md` in the slice that introduces each behaviour.

## Tests (`cd packages/memory && node --test test/*.test.ts`; real temp vault, injected decider, existing style in `test/memory.test.ts`)

1. Migration (C2): root notes classified into User/Global; no model → all Global + inbox; second run no-op.
2. Decay/lifecycle (C7): importance-1 unused 8d archived; stored 5 never below 4; archived importance-1 deleted after 30d (after first-delete review gate); recent use prevents archive.
3. Usage rules (C8): 3 sessions in 7d → +1 auto; 3→4 → review; use from 2 projects → tier-up review item.
4. Topic merge (C9): 3 small same-tag project notes → one `topic` note, originals superseded; cluster containing a User note or rule → review.
5. Schedule (C6): weekly due after 7d; first run in month is full; incremental excludes untouched unused notes from model review.
6. Tier scope (C1): `scope: user` write lands in `Agent/User/`; search `scope=project` excludes it.
   No tests for command parsing, autocomplete, timer unit text (smoke covers them).

## Verification

- Per slice: `cd packages/memory && node --test test/*.test.ts`, `pnpm lint`, `pnpm typecheck` (root).
- End: smoke in a `/tmp` vault copy via `pi -p --model alias/claude-haiku-5-5` running `/memory migrate`, `/memory consolidate --full --dry-run`, real run, `/memory status`; verify on disk (git log, tree, inbox, `index.db` `user_version`, `systemctl --user cat pi-memory.timer` after `timer install`).
