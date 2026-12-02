---
name: greenmask
description: Builds anonymized or subsetted PostgreSQL dumps with Greenmask (dump, restore, validate, list-dumps, transformers, subset_conds, s3 or directory storage). Use when a user wants prod-like data for dev, staging or CI without real PII, a masked or smaller copy of a Postgres database, or has a greenmask.yml or config.yml with a transformation section. Not for plain backups (pg_dump) or MySQL.
---

# Greenmask

Produce a masked, optionally smaller, restorable copy of a PostgreSQL database. Work through the steps in order; `validate` always comes before `dump`.

Docs are the source of truth: https://www.greenmask.io/docs/greenmask/ (0.2, latest v0.2.27 when this was written). Every command and key below comes from them; the page for each reference file is named at the top of that file. Check `greenmask --version` against the docs before trusting a newer flag.

## When to use it

- **Greenmask**: dev, test, staging or CI needs real-shaped data but must not hold real PII; or a consistent subset of a large database; or restoring one table from a dump.
- **Plain `pg_dump` / `pg_restore`**: a faithful backup, a migration, or any copy where masking is not wanted. Greenmask adds nothing there.
- Not covered: MySQL (docs say beta), arcave environment resets (separate tool, mentioned in the docs only as a way to avoid re-restoring).

## How it works (enough to debug)

- Greenmask handles only the **data** section itself. **Pre-data** (table definitions) and **post-data** (indexes, triggers, constraints, PK/FK) go through `pg_dump` and `pg_restore`.
- Output is `pg_dump` **directory format**, data written with `COPY` in TEXT format, so `pg_restore` can read a Greenmask dump.
- Storages: `directory`, `s3`, and also `azure` and `ssh` (see [config reference](references/config.md)).
- Supported PostgreSQL: 14, 15, 16, 17, 18 (19 is beta). The `pg_bin_path` binaries must match the server's major version.
- Stateless: nothing is installed in the database, and `dump` needs no schema change.

## Workflow

```
- [ ] 1. Inventory: which columns hold PII, which tables are huge
- [ ] 2. Write config.yml (common, storage, dump, restore)
- [ ] 3. Pick a transformer per sensitive column
- [ ] 4. greenmask validate, fix every error
- [ ] 5. greenmask dump
- [ ] 6. greenmask restore into a NON-production database
- [ ] 7. Check the restored data, then schedule or script it
```

### 1-2. Inventory and config

Install and flags: [references/commands.md](references/commands.md). Config sections and every key: [references/config.md](references/config.md). Minimal shape:

```yaml
common:
  pg_bin_path: "/usr/lib/postgresql/17/bin"   # must match server major version
storage:
  type: directory
  directory:
    path: "/var/lib/greenmask/dumps"
dump:
  pg_dump_options:
    dbname: "host=db.example user=dumper dbname=app"   # password via PGPASSWORD
    jobs: 4
  transformation:
    - schema: public
      name: users
      transformers:
        - name: RandomEmail
          params: { column: email, engine: hash }
restore:
  pg_restore_options:
    jobs: 4
    dbname: "host=localhost user=postgres dbname=app_dev"
```

Keep secrets out of the file: use the `PG*` variables (`PGPASSWORD`). The docs say `${VAR?message}` interpolation works in string values, but one project on 0.2.27 saw no expansion and used `envsubst` ([field notes](references/field-notes.md) A3): test it before relying on it. Transformer `params` are not interpolated unless the transformer sets `resolve_env: true`. Do not set `data-only` under `pg_dump_options`; Greenmask runs its own schema stage and the dump fails ([A2](references/field-notes.md)).

### 3. Choose transformers

Run `greenmask --config=config.yml list-transformers` and `show-transformer NAME`. Names are case-sensitive PascalCase; `nullify` or `random_email` fails with `transformer not found`. Catalogue and selection rules: [references/transformers.md](references/transformers.md). Rules of thumb from the docs:

- Need the same input to give the same output (join keys, FK values, reproducible runs): `engine: hash`, and set a secret `GREENMASK_GLOBAL_SALT`. Hash does not guarantee uniqueness.
- A column with `UNIQUE`, `CHECK` or `NOT NULL`: read the `column_properties` in `show-transformer`; `validate` warns on likely violations.
- Value depends on another column: `dynamic_params`, or `TemplateRecord`.
- Apply only to some rows: `when` expression.
- Partitions: one entry on the parent with `apply_for_inherited: true`.
- A PK that FKs reference: `apply_for_references: true` with a hash-engine transformer from the supported list.
- No per-column exclude exists. Mask with `SetNull`/`Replace`/`Hash`, use a custom `query`, or skip the table data (`exclude-table-data`).

### Subset (smaller dump)

Put `subset_conds` on a table; tables that depend on it are filtered to stay consistent. Always write conditions fully qualified, `schema.table.column`; an unqualified column gives `column reference ... is ambiguous`. Details, virtual and polymorphic references: [references/subset.md](references/subset.md).

### 4. Validate, then dump

```bash
greenmask --config=config.yml validate --warnings --data --diff --diff-mode=summary --rows-limit=100
greenmask --config=config.yml dump
```

- `validate` and `dump` both check the config against the live schema; an `error` severity warning stops `dump` and writes nothing.
- `--diff` prints original values beside transformed ones. Where the output is kept (CI logs, shared terminals, agent transcripts), use `--diff-mode=summary`: counts only, no values.
- Add `--schema` to compare against the previous dump and catch new columns that nothing masks. Add `--strict` in CI to exit non-zero on unresolved warnings.
- Read the summary: a transformed column that kept most values is a no-op transformer.

### 5-6. Dump and restore

`dump` prints a dump ID; `list-dumps` shows it. `restore latest` or `restore DUMP_ID`. Partial restore, `--restore-in-order`, `--batch-size`, `--inserts`, and script hooks are in [references/commands.md](references/commands.md). Restore only into a disposable or non-production target; `--clean` drops objects.

## Failure modes

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| `transformer not found` | Wrong name or case | `list-transformers` |
| `column does not exist` (dump stops with `fatal validation error`) | Typo or generated column | Fix `column`; target the source columns of a generated column |
| `received unknown parameter` | Misspelled param | `show-transformer NAME` |
| Possible constraint violation warning | NOT NULL, CHECK, UNIQUE, FK | Different transformer, `keep_null`, `dynamic_params`, or hash engine |
| `column reference ... is ambiguous` | Unqualified column in `subset_conds` | `schema.table.column` |
| `syntax error at or near ")"`, then `ambiguous` (42702), with a self-referencing table in the subset | Recursive query bug reported on 0.2.27 | Exclude that table's data and copy it separately; see [field notes](references/field-notes.md) A6 |
| Subset returns nothing | A related row fails the condition (cycles) | Widen the condition; see subset reference |
| Table not filtered by subset | No FK to a filtered table | Declare a `virtual_references` entry |
| Subset query slow | Missing indexes on filter columns | Add indexes or dump from a replica; `--log-level=debug` shows the SQL, and `COPY (SELECT` in `pg_stat_activity` shows progress |
| Wrong `pg_dump` version errors | `pg_bin_path` major differs from server | Point at matching binaries |
| `when` fails on first row with `invalid operation: cannot call nil` | `record.<col>` names a missing column | Fix the column; `validate --data` finds it |
| Values lost or corrupted after dump | Greenmask 0.2.24 or earlier bug (fixed in 0.2.25, release notes) | Upgrade and re-dump |
| Sequences reset on restore with PG 18 | Missing sequence privileges (0.2.23 makes the dump fail instead) | Follow the remediation hint in the error (the dump role needs sequence read privileges) |

Always use a recent 0.2.x: 0.2.25 fixed silent data corruption in transformed values and 0.2.27 fixed columns that could be left unmasked (release notes in [references/config.md](references/config.md)).

## Verify

Before calling it done: `validate` exited 0 (with `--strict` in CI), `list-dumps` shows `done` and `TRANSFORMED` true, and a restore into a scratch database has no real values in the masked columns (sample them with SQL, do not rely on the diff alone).

## Field notes

Observations from one real project (Greenmask 0.2.27, PostgreSQL 18), reported but not reproduced here, including a mise install route and where they contradict the docs: [references/field-notes.md](references/field-notes.md).
