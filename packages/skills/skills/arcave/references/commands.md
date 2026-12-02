# arcave commands

Sources: https://www.greenmask.io/docs/arcave/installation, /getting_started, /reference/cli, /reference/cli/savepoint_create, /reference/cli/rollback, /reference/cli/session, /reference/requirements, /use_cases/agent_loops, /use_cases/migration_testing, /use_cases/prod_like_data; release https://github.com/GreenmaskIO/arcave/releases/latest (read: v0.1.0-alpha.6, marked alpha, "do not use in production yet"; savepoints from one alpha may not be readable by the next).

## Requirements and install

- Docker 25+ (or Podman, via its Docker-compatible socket in `DOCKER_HOST`), daemon reachable by the user. No `docker` CLI or compose plugin needed by arcave itself.
- Linux (amd64, arm64, armv6, armv7, ppc64le, riscv64, s390x) and macOS (amd64, arm64). No Windows build.
- Install: `curl -fsSL https://greenmask.io/arcave/install.sh | bash` (latest into /usr/local/bin); pin with `... | bash -s -- --version vX.Y.Z`, other dir `--dir ~/.local/bin`. Verify: `arcave --version`.
- Piping a remote script to bash: only with the user's approval.

## Commands

| Command | Does |
|---|---|
| `arcave init [--name <tenant>]` | Writes `.arcave/config.yaml`. Storage defaults to `.arcave/storage` (directory); S3/Azure/SFTP configurable in the config. |
| `arcave savepoint create [name] [--description ...]` | Stops services, captures, restarts. Aliases `save`, `sp`. |
| `arcave savepoint list [--sort asc] [--include-safety-snapshots]` | Newest first; safety snapshots hidden by default. Alias `ls`. |
| `arcave savepoint remove <id\|name>` / `--retain-recent N` / `--retain-for 7d` / `--dry-run` | Deletes savepoints. Alias `rm`. Shared data is freed by `gc`. |
| `arcave rollback <id\|name\|latest> [--no-safety-snapshot]` | Destructive restore. `--no-safety-snapshot` means nothing can undo it and a failure is not auto-reverted. |
| `arcave up [savepoint]` / `arcave down` | `down` removes containers, networks and volumes (take a savepoint first). `up` rebuilds from newest or named savepoint; refuses if anything of the project remains (`--force` drops it first, no backup). |
| `arcave status` | Read-only: what is running, deployed savepoint, replica state, in-progress or interrupted rollback. |
| `arcave gc [--dry-run]` | Frees unused store data and retires old safety snapshots. Takes no `-p`. Not while another machine works in the same session on a shared store. |
| `arcave session create [--name N] [--from S]` | New empty or forked session. Does not switch to it. |
| `arcave session list [--all]` / `show [S]` / `current` / `set S` / `unset` | Inspect or switch. Current session is in `.arcave/current_session` (this host only). |
| `arcave session remove [--force] S` | Deletes a session; `baseline` needs `--force` and is only emptied; the current session needs `--force`. |
| `arcave mcp [--session S]` | Stdio MCP server; tools include `savepoint_create`, `savepoint_list`, `savepoint_remove`, `rollback`, `up`, `down`, `gc`, `status` and seven `session_*`. Every savepoint tool takes `compose_project`. Start it in the project directory. |

## Global flags and env

- `-p/--project-name` (or `ARCAVE_COMPOSE_PROJECT_NAME`): compose project as `docker compose ls` shows it. Not needed for `init`, `mcp`, `gc`, `session`. Note `ARCAVE_COMPOSE_PROJECT_NAME` also sets the storage tenant; `ARCAVE_PROJECT_NAME` is the tenant alone.
- `--session` / `ARCAVE_SESSION`: session by name or id; else the current session, else `baseline`. `current` and `latest` are not valid there.
- `--wait-timeout` (default 2m), `--stop-timeout` (default 10s), `--log-format text|json`, `--progress auto|tty|log|json`, `--format auto|json|text`, `--config`.
- Durations need a unit (`90s`, `5m`).
- Selecting a savepoint: `latest`, a UUID (id), or a name. Only an id reaches a hidden safety snapshot.
- Name must not contain `/`.

## Failure shapes seen in the docs

- `compose project "myapp": no containers found: ...`: project was `down`ed; bring it up once.
- `unsupported docker daemon: ... needs Docker 25 or newer`.
- `another arcave command is already running in this project`: a second state-changing command is refused, not queued.
- `savepoint name is already taken: ...`.
