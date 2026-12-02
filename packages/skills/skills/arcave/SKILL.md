---
name: arcave
description: Saves and restores the whole live state of a Docker Compose project with arcave (volumes, container filesystems, images, compose spec) using savepoints, rollback, and forked sessions. Use before a risky migration, experiment, or unattended agent session on a compose project that you may need to undo, to branch environment state, or when asked about arcave. Not for source-code versioning or production.
---

# arcave

arcave gives a Docker Compose project the save/restore/branch semantics code already has. It saves the live environment under the code, not the source tree. Alpha software (latest release read: v0.1.0-alpha.6): commands, flags, config keys and the storage format can change between releases. Run `arcave --help` if a command here is refused.

Composes with the `docker` skill (compose files, health checks, volumes). To get prod-like masked data into the project before saving a baseline, use the `greenmask` skill, then save.

## Read this first: a savepoint stops the project

`arcave savepoint create` **stops every service of the compose project, captures, then restarts them and waits for health checks.** `arcave rollback` stops and rebuilds them. Anything running, connected, or in progress is interrupted, for seconds on a small project and minutes on large volumes.

- Never run either against a project someone else is using, a shared dev stack, or production.
- Tell the user before the first savepoint of a session that the services will restart.
- Only one state-changing arcave command runs per project at a time; two agents on one compose project is not supported.
- arcave is an undo, not a sandbox: the agent still works on the real daemon, volumes and ports.

## When to use / not use

Use when the project holds state that is slow to rebuild and you are about to change it: a destructive migration, a schema experiment, a test run that mutates data, an agent loop that may leave the environment corrupted, or when several lines of work need to start from the same baseline.

Do not use for:
- Versioning source code (that is git).
- Production, or any environment that must not be stopped.
- Point-in-time recovery: you can only return to a savepoint you took.
- Side effects outside the compose project (cloud databases, sent webhooks, consumed messages): rollback does not undo them.
- Windows hosts (no build), or Docker older than 25 (Podman is supported with caveats).
- Anything in [references/limitations.md](references/limitations.md); read it before building a workflow on arcave.

## Model

- **Savepoint**: a named capture of volumes and mounts, every container's writable layer, the images, and the compose spec as it was running. Name is unique per compose project and session, cannot contain `/`, and cannot be `latest` or a UUID.
- **Rollback**: rebuilds the project the savepoint recorded (added services vanish, removed ones return), then writes the volumes back. Destructive: everything written since is gone, bind mounts (your host directories) included. It first takes a hidden **safety snapshot**; rolling back to that id undoes the rollback.
- **Session**: an independent line of savepoints. `baseline` is the default. A **fork** (`session create --from`) copies a whole session; it deploys nothing, so roll back inside the new session to start working on a state.

## Preconditions

1. The project must exist in the daemon: `docker compose up -d`, then `docker compose ls` for the project name. `docker compose stop` is fine; `docker compose down` makes `savepoint create` fail. A rollback still works on a downed project.
2. `arcave init` once in the project directory (writes `.arcave/config.yaml`, nothing else). Add `.arcave/` to `.gitignore`.
3. Name the compose project: `-p <project>` or `export ARCAVE_COMPOSE_PROJECT_NAME=<project>`.
4. Stateful services need a health check. Without one a service counts as up as soon as it starts, and arcave does not warn.
5. Data must live in volumes; container-written files are captured but volumes are the reliable place.

## Safe loop (agents and migrations)

```bash
arcave -p "$P" savepoint create before-change --description "why"   # 1. STOPS and restarts the project
# 2. apply the change (migration, seed, code, agent step)
# 3. validate (tests, queries, health)
arcave -p "$P" rollback before-change                              # 4. only on failure
arcave -p "$P" rollback latest && arcave gc                        # optional cleanup of safety snapshots
```

Order and rules:
1. Savepoint **before** acting; read its output, especially `Warnings` / `summary.notices` (what it left out). Do not rely on a savepoint whose notices say a needed volume was skipped.
2. Use a unique name per attempt (`attempt-3`, `ci-$RUN_ID`); a repeated name is refused.
3. Validate with a real check, not "the command exited 0".
4. On failure, `rollback <name>`; to retry from the same state, roll back again. Snapshot again before each next change on success.
5. Raise `--wait-timeout 5m` on slow-starting projects so a timeout is not read as a failed change.
6. Piped stdout prints JSON, logs go to stderr: `SP=$(arcave savepoint create "attempt-$N" | jq -r .id)`. Roll back by `$SP` or name.
7. When done, `arcave savepoint remove --retain-recent 5` and `arcave gc` (safety snapshots pile up until gc runs).
8. Exit code 1 is any failure (cause on stderr); 130 is interrupted. If a rollback was interrupted, run `arcave -p "$P" status` and follow [references/limitations.md](references/limitations.md) before any other change.

Agents can use `arcave mcp` (stdio MCP server) instead of the shell; see [references/commands.md](references/commands.md).

## Branching

```bash
arcave session create --from baseline --name experiment   # copy; deploys nothing
arcave session set experiment                             # or --session / ARCAVE_SESSION
arcave -p "$P" rollback <savepoint>                       # deploys it, in that session
```

A fork copies all data (cost = size of the source session). Keep `baseline` for known-good baselines and work in forks; `arcave session remove <name>` drops a finished line.

## Capture labels

Exclude caches, scratch dirs or stateless layers with `arcave.*` labels on compose services or volumes, for example `arcave.mounts.exclude: /app/cache`. Labels are read from the running containers, so recreate them (`docker compose up -d`) after editing. A bad label fails `savepoint create` before anything stops. A rollback cannot restore what was excluded (an excluded anonymous volume comes back empty). Full list: [references/capture-labels.md](references/capture-labels.md).

## Before you finish

- State what was saved, under which session and name, and what a rollback would do.
- Mention anything in the savepoint's `Warnings` / `not_covered`.
- Do not claim a rollback worked until `arcave status` and your validation pass.

## References

- [references/commands.md](references/commands.md): install, commands, flags, session and MCP details.
- [references/capture-labels.md](references/capture-labels.md): labels, precedence, effects on rollback.
- [references/limitations.md](references/limitations.md): limitations, rollback side effects, recovery.
