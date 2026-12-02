# Command reference

Sources: https://www.greenmask.io/docs/greenmask/commands , `/commands/dump`, `/commands/restore`, `/commands/validate`, `/commands/list-dumps`, `/commands/list-transformers`, `/commands/show-transformer`, `/commands/show-dump`, `/commands/delete` (all under https://www.greenmask.io/docs/greenmask).

```
greenmask --config=config.yml [--log-format=json|text] [--log-level=debug|info|warn] COMMAND
```

Commands: `validate`, `dump`, `restore`, `list-dumps`, `show-dump`, `delete`, `list-transformers`, `show-transformer`. `--help` works anywhere.

## validate

Flags: `--data` (test-dump `--rows-limit` rows, default 10), `--diff`, `--diff-mode values|summary`, `--diff-unchanged-threshold` (default 90), `--format text|json`, `--rows-limit`, `--schema` (diff against previous dump), `--strict`, `--table` (repeatable, one schema only), `--table-format vertical|horizontal`, `--transformed-only`, `--warnings`.

Non-zero exit on: any error; a warning of severity `error`; `--strict` with an unresolved warning; `--schema` with schema differences. `--warnings` only controls printing. `summary` needs `--data` and `--diff` (`--data` + summary without `--diff` is an error) and prints counts only, never values, so it is the mode for logs that are kept. Run without `--table` to see every error that would stop `dump`. Accept a warning by adding its `hash` to `validate.resolved_warnings` (an `error` hash cannot be resolved).

Severity: `error` (fatal), `warning`, `info`, `debug`. Errors cover: `table is not found`, `transformer not found`, `received unknown parameter`, `column does not exist`, `column not found` (Cmd).

## dump

1. Dumps data, 2. validates, 3. transforms, 4. stores. Same flags as `pg_dump`, plus `--description` and `--pgzip`. Notable: `-d/--dbname`, `-j/--jobs`, `-t/--table`, `-T/--exclude-table`, `--exclude-table-data`, `-n/--schema`, `-N/--exclude-schema`, `-O/--no-owner`, `-X/--no-privileges`, `--load-via-partition-root`, `--section`, `-s/--schema-only`, `-a/--data-only`, `--exclude-extension` (needs pg_dump 17+), `--no-synchronized-snapshots`, `--lock-wait-timeout`, `--snapshot`, `--strict-names`. The docs' help text for `-N/--exclude-schema` reads "dump the specified schema(s) only" (apparent copy error; the config example uses `exclude-schema`, pg_dump semantics are exclusion). Dump fails with `context error: fatal validation error` on any `error` warning and writes nothing.

## restore

```
greenmask --config=config.yml restore DUMP_ID
greenmask --config=config.yml restore latest
```
Same flags as `pg_restore` plus: `--batch-size N` (rows per COPY batch; errors surface per batch, commit only if all batches succeed), `--pgzip`, `--restore-in-order` (topological order; cycles are warned about and not guaranteed), `--inserts`, `--on-conflict-do-nothing` (unique/exclusion only), `--overriding-system-value`, `--use-session-replication-role-replica`. Others: `-j/--jobs`, `-t/--table`, `-n/--schema`, `-N/--exclude-schema`, `--section`, `-c/--clean`, `-C/--create`, `-a/--data-only`, `-s/--schema-only`, `-1/--single-transaction`, `-e/--exit-on-error`, `--disable-triggers`, `-L/--use-list`. `--inserts` is much slower than COPY; use it only for adding rows to an existing database.

Partial restore: `-t schema.table` restores one table; Greenmask downloads only the data it needs from the dump (architecture page).

## list-dumps

`-q/--quiet` prints only IDs. Columns: ID, DATE, DATABASE, SIZE, COMPRESSED SIZE, DURATION, TRANSFORMED, STATUS (`done`, `in progress`, `failed`, `unknown or failed`), DESCRIPTION. A dump is `failed` if its heartbeat (written every 15 minutes) is missing or over 30 minutes old.

## show-dump

`greenmask --config=config.yml show-dump DUMP_ID [--format text|json]` prints the TOC like `pg_restore -l`.

## list-transformers / show-transformer

`list-transformers [--format text|json]`; `show-transformer NAME [--format text|json]` prints parameters with `required`, `default_value` (base64 in JSON), `column_properties` (`nullable`, `unique`, `affected`, `allowed_types`, `skip_on_null`).

## delete

`delete DUMP_ID`, or bulk: `--before-date RFC3339`, `--retain-for 1w5d`, `--retain-recent N`, `--prune-failed`, `--prune-unsafe` (with `--prune-failed`), `--dry-run`. Always `--dry-run` first.
