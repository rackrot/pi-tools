# Limitations and recovery

Source: https://www.greenmask.io/docs/arcave/reference/limitations, /how_it_works, /getting_started, /use_cases/prod_like_data, /use_cases/agent_loops. Check the page again for the installed version.

## Stated limitations

- **Project is stopped for every operation.** `savepoint create` and `rollback` stop services, move data, start them. Suits environments allowed to go down, not production. `arcave.capture.mode: pause` freezes instead for a savepoint (a rollback still stops everything); a savepoint resumes any replica it finds frozen, with a warning.
- **Slow shutdown captured mid-crash.** A container not stopped within `stop_timeout` (10s) or its `stop_grace_period` is killed; its volume is captured as of the kill and the savepoint still reports success. Named in `detail.not_covered.killed_containers`. Give slow services a long `stop_grace_period`.
- **No health check means "up".** Savepoint may capture a half-started database and rollback may report success early.
- **No point-in-time recovery.** Only savepoints you took.
- **One environment at a time, one writer per project.** No side-by-side copies, no diff or merge. A second state-changing command fails at once.
- **Rollback does not undo the outside world** (cloud DBs, sent webhooks, consumed messages).
- **Hooks are arcave's own.** Compose `pre_stop`/`post_start` hooks do not run; a timed-out hook keeps running in the container; a rollback runs no hooks.
- **Compose settings not surviving a rollback:** `build`, `profiles`, `develop`, `x-` keys not applied; `pre_start`/`post_start`/`pre_stop` hooks do not run; `env_file` not applied (variables kept); optional `depends_on` becomes required; new MAC address; network subnet may change.
- **After a rollback, restored containers run on `arcave/...:sp-<id>` images.** A manual `docker compose up` recreates them from the compose file and drops the restored container files (volume data stays). Roll back again to get them back.
- **Volumes:** `subpath:` mounts capture and restore the whole volume. Anonymous volumes need their container to exist. Unmounted `external: true` volumes are not captured. A declared named volume missing from the daemon is an error (bring the project up once).
- **Excluded data is not restored** (see capture-labels.md). A rollback does not reload stored images into Docker.
- **Fork cost.** `session create --from` copies everything; every other state-changing command is refused until the copy ends. A failed fork shows in `session list --all` as `failed`; `session remove <id>` frees it.
- **Space.** Safety snapshots accumulate until `arcave gc` runs (full copies on `fullcopy`). Run gc periodically or after rollback, or set `rollback.safety_snapshot: false`.
- **Shared store:** do not run a deleting `arcave gc` while another machine works in the same session. Do not run `arcave gc` while a rollback runs from another checkout or session on the same daemon.
- **Podman:** a rollback across Docker and Podman is not guaranteed; `links:` unsupported; `podman-compose` untested.
- **macOS:** the `cdc` backend can fail on host bind mounts under VirtioFS (use a named volume, gRPC FUSE, or `fullcopy`).
- **Storage:** encryption hides contents, not names or shape; SFTP storage does not check host keys. Alpha: formats may change without migration.
- **Unmasked data risk:** a savepoint captures every volume in the project. If an unmasked source database runs in the same project, the store holds it (https://www.greenmask.io/docs/arcave/use_cases/prod_like_data). Keep dump storage outside the project too: a rollback reverts it.

## Interrupted rollback

If a rollback is killed partway, arcave writes an inflight marker (an `arcave-inflight-*` volume on the daemon) and refuses `up`, `down`, `savepoint create` and every rollback except the recovery. Run `arcave -p <project> status`, then roll back to the safety snapshot id it names (or, if none was taken, re-run the same rollback or roll back to any savepoint). Recover before `savepoint remove`, `session remove` or `gc`, which do not read the marker and can delete the snapshot you need. Never run `docker volume prune -a` while a rollback is interrupted. Detailed steps: https://www.greenmask.io/docs/arcave/reference/troubleshooting#an-interrupted-rollback (page not read).

A failed rollback that arcave reverted can leave orphan anonymous volumes; remove them with `docker volume rm`.
