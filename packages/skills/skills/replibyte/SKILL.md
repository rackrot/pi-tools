---
name: replibyte
description: 'Install, configure and run Replibyte (Qovery, Rust CLI) to seed dev/staging databases from anonymized production dumps: conf.yaml source/transformers/subset/datastore/destination, `dump create|list|restore|delete`, transformers, S3/GCS/local datastores, PostgreSQL/MySQL/MongoDB. Use whenever a task mentions Replibyte or replibyte.yaml, or asks to copy, anonymize, mask or subset production data into a dev or test database with a config-driven tool. Read it before answering from memory: the docs mix old `backup` commands with the current `dump` ones.'
---

# Replibyte

Replibyte dumps a production database, transforms sensitive columns on the fly, optionally subsets, compresses and encrypts the stream, and stores it in a datastore (S3-compatible or local disk). Any dump can then be restored into a dev database of the **same engine**. Supports PostgreSQL, MySQL/MariaDB and MongoDB.

Not for cross-engine migration or general ETL (the project says it is not an ETL), nor live replication.

Maintenance caveat: the last upstream commit is May 2024 (v0.10.0). Tell the user before recommending it for a long-lived pipeline; check https://github.com/Qovery/Replibyte for a newer release first.

## Concepts

`Source -> (Subset) -> (Transformer) -> (compress) -> (encrypt) -> Datastore -> Destination`

- **Source**: database to dump (`connection_uri`) or a dump file/stdin.
- **Transformer**: per-column rewrite of values (fake name, email, redaction...).
- **Subset**: keep a consistent sample (e.g. 10% of `orders` plus the rows they reference). PostgreSQL only.
- **Datastore**: where dumps live. Stateless: the dump list is an index file in the datastore, there is no server or API.
- **Destination**: database restored into. Must match the source engine.

## Install

Pick one (the user's platform decides):

```shell
brew tap Qovery/replibyte && brew install replibyte            # macOS
docker run -it --rm -v "$(pwd)/replibyte.yaml:/replibyte.yaml:ro" \
  ghcr.io/qovery/replibyte --config replibyte.yaml <subcommand> # Docker (add -v ./store:/datastore for local_disk)
git clone https://github.com/Qovery/replibyte && cd replibyte && cargo build --release   # source -> target/release/replibyte
```

Linux: download the `linux-musl.tar.gz` asset from the latest GitHub release, untar, `chmod +x`, move to `/usr/local/bin`.

Verify with `replibyte --version`. Prerequisites when Replibyte creates/restores dumps itself: the engine's client binary on PATH (`pg_dump`/`psql`, `mysqldump`/`mysql`, `mongodump`/`mongorestore`), and Docker for `restore local`. Telemetry is on by default; pass `-n` / `--no-telemetry` to disable.

## Workflow

1. Write `conf.yaml` (see [config reference](references/config.md)). Keep secrets as `$ENV_VAR`; they are substituted at runtime and a missing variable is an error. Never inline credentials.
2. Inspect first: `replibyte -c conf.yaml source schema` (shows tables/columns so you can pick columns to transform) and `replibyte -c conf.yaml transformer list`.
3. Create: `replibyte -c conf.yaml dump create` (add `-n <name>` to name it).
4. Check: `replibyte -c conf.yaml dump list`.
5. Restore, one of:
   - `dump restore local -v latest -i postgresql` (spawns a Docker container; `-t` image tag, `-p` host port, `-r` remove on Ctrl-C)
   - `dump restore remote -v latest` (into `destination.connection_uri`; PostgreSQL wipes the schema first unless `wipe_database: false`)
   - `dump restore local -v latest -o > dump.sql` (stream to stdout to inspect)
6. Prune: `dump delete <name>` | `--older-than=14d` (days only) | `--keep-last=10`.

`-c/--config` is global and required, and goes before the subcommand. Dumps from a file or pipe:

```shell
replibyte -c conf.yaml dump create -f dump.sql -s postgresql
cat dump.sql | replibyte -c conf.yaml dump create -i -s postgresql
```

`-s` is required with `-i` and valid values are `postgresql|mysql|mongodb`. Manual dumps need row-per-INSERT form: `pg_dump --column-inserts --no-owner`, `mysqldump --skip-extended-insert --complete-insert`, `mongodump --archive`.

## Rules and gotchas

- **Default to secure**: any column holding PII (names, emails, phones, cards, addresses, free text) needs a transformer. Columns without one are copied verbatim. Verify by restoring and sampling, not by trusting the config.
- Transformer names and CLI flags differ across the old docs. Trust `transformer list` and `--help` of the installed binary. Older pages show `backup run`/`--remote`; the current command is `dump create`/`dump restore`.
- The config enum accepts `credit-card` (one doc page shows `card-number`, which does not match). `random-date` exists in the binary but is missing from some doc tables.
- `phone-number` is US-format only. `redacted` only affects strings longer than 3 characters.
- Subsetting is PostgreSQL-only, random-percent strategy only; start `database_subset.table` at the root table, and list lookup tables in `passthrough_tables`.
- GCS and local-disk datastores: create the bucket/directory yourself, and do not enable object versioning on GCS.
- Give the S3 credentials only get/list/put on the dedicated bucket. Use `encryption_key` if dumps hold anything sensitive that survives transformation.
- MongoDB: collection = table, document = row; nested fields use dot paths (`contact.email`) and arrays use `contacts.$[].email`.
- Custom transformers: a WASI `.wasm` module reading one value on stdin and writing one on stdout, configured as `transformer_name: custom-wasm` with `transformer_options.path`.

## Done when

`dump list` shows the new dump, a restore succeeds into a scratch database, and a spot query shows the sensitive columns changed. If you could not run it (no DB/datastore), say so.
