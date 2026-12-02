# Configuration reference

Sources: https://www.greenmask.io/docs/greenmask/configuration , https://www.greenmask.io/docs/greenmask/installation ,
https://www.greenmask.io/docs/greenmask/architecture , release notes https://www.greenmask.io/docs/greenmask/release_notes/greenmask_0_2_27 (also `_0_2_25`, `_0_2_23`).

## Install

- Prerequisite: PostgreSQL client utilities matching the **major version of the destination server**.
- Script (Linux, macOS): `curl -fsSL https://greenmask.io/install.sh | sh`; pin with `sh -s -- --version v0.2.26 --bin-dir "$HOME/.local/bin"`. Flags: `-v/--version` (with the `v` prefix), `-b/--bin-dir`, `-y/--yes`, `--debug`. Its checksum comes from the same archive, so it only catches corruption, not tampering.
- Other: release archives on GitHub, `docker run -it greenmask/greenmask:latest` (also `ghcr.io/greenmaskio/greenmask:latest`), `brew install greenmask`, `make build` from source. Windows: archives exist, the install script does not support it.

## File layout

Six sections: `common`, `log`, `storage`, `dump`, `restore`, `custom_transformers`. A `validate` section also exists for the `validate` command. Config path: `--config` flag or `GREENMASK_CONFIG`; the flag wins. The config file is mandatory.

String values support `${VAR}`, `${VAR:-default}`, `${VAR-default}`, `${VAR?message}` (exit if unset), `$$VAR` (literal). Transformer `params` are not interpolated unless that transformer sets `resolve_env: true`. Quote values with YAML special characters. Any config key can also be set by env var: dot becomes `_`, uppercased (`LOG_LEVEL`).

## common

- `pg_bin_path`: PostgreSQL binaries; their version must match the server.
- `tmp_dir`: holds `toc.dat` during a run, default `/tmp`, cleaned up afterwards.
- `timezone`: zone used by `dump` and `validate` to read `timestamptz`; IANA name, default `UTC`, env `COMMON_TIMEZONE`; `restore` ignores it. (Added in 0.2.27.)

## log

`level`: `debug|info|warn` (default `info`). `format`: `json|text` (default `text`).

## storage

`type`: `directory`, `s3`, `azure`, `ssh`.

- `directory.path`.
- `s3`: `endpoint`, `bucket`, `prefix`, `region`, `storage_class`, `no_verify_ssl`, `access_key_id`, `secret_access_key`, `session_token`, `role_arn`, `session_name`, `max_retries`, `cert_file`, `max_part_size`, `concurrency`, `use_list_objects_v1`, `force_path_style`, `use_accelerate`, `sse` (`AES256|aws:kms|aws:kms:dsse`), `kms_key_arn`, `bucket_key_enabled`. Cloudflare R2: endpoint without the bucket name, `force_path_style: true`, `region: us-east-1`. MinIO example: `endpoint: http://localhost:9000`, `bucket`, `region`, keys.
- `azure`: `container` and `storage_account` required; `prefix`, `access_key`, `sas_token`, `endpoint`, `endpoint_suffix`, `environment_name`, `buffer_size`, `max_buffers`, `try_timeout`, `blob_store_api_version`. Without `access_key`/`sas_token` it uses the default Azure credential chain.
- `ssh`: `host` and `user` required; `port` (22), `password` or `private_key_path` (one required), `prefix`. Host-key verification is disabled (docs say a known_hosts option is a TODO); do not use over untrusted networks.

## dump

- `pg_dump_options`: map of dump flags using the long flag name without dashes, e.g. `dbname`, `jobs`, `exclude-schema`, `exclude-table-data`, `table`, `load-via-partition-root`, `no-owner`, `no-privileges`. Flag list: [commands.md](commands.md). Connection can also come from `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`.
- `transformation`: list of table entries with `schema`, `name`, `subset_conds`, `query`, `columns_type_override`, `apply_for_inherited`, `when`, `transformers` (each `name`, `params`, optionally `when`, `dynamic_params`, `apply_for_references`, `resolve_env`). Nothing else is accepted on a table entry.
  - `query`: custom `COPY (query)`; must return every non-generated column in table order; risks constraint violations on restore; replaced by the generated query when the table is in a subset.
  - `columns_type_override`: e.g. `post_code: "int4"` so an int transformer can run on a text column.
  - Generated (`GENERATED ALWAYS ... STORED`) columns are not dumped and cannot be targeted.
  - With partitioned tables the docs recommend `load-via-partition-root`.
- `virtual_references`: see [subset.md](subset.md).

## validate (section)

`tables`, `data`, `diff`, `rows_limit` (10), `resolved_warnings` (hash list), `table_format`, `format`, `schema`, `transformed_only`, `warnings`, `strict`, `diff_mode` (`values|summary`), `diff_unchanged_threshold` (90). Mirrors the CLI flags in [commands.md](commands.md).

## restore

- `pg_restore_options`: map of restore flags, long names without dashes (`jobs`, `dbname`, `table`, `pgzip`, `inserts`, `on-conflict-do-nothing`, `restore-in-order`, `exit-on-error`).
- `scripts`: per stage `pre-data|data|post-data`, list of `{name, when: before|after, query | query_file | command: [cmd, args...]}`.
- `insert_error_exclusions`: `global` and per-`tables` entries with `error_codes` and `constraints`; only meaningful with `--inserts`.

## custom_transformers

Definitions of external stdin/stdout transformers; once configured they show in `list-transformers`. The docs index page still lists "Custom transformers" as coming soon and gives no config example; the documented route is the `Cmd` transformer ([transformers.md](transformers.md)). Treat the `custom_transformers` key shape as unverified.

## Parallelism

`jobs` (default 1) is a flag for both `dump` and `restore`; `--pgzip` parallelises compression and decompression. `--no-synchronized-snapshots` exists for dump with parallel jobs.

## Release-note facts worth knowing

- 0.2.25: fixed data corruption present in all earlier releases (a byte after `\.` or `\N` in transformed values was dropped). Dumps from 0.2.24 or earlier are not repaired; re-dump.
- 0.2.23: dump fails when sequence privileges are missing on PostgreSQL 18+ (previously every sequence was silently reset on restore). Generated columns in subset queries fixed.
- 0.2.27: fixes `RealAddress`, `Dict` (`fail_not_matched: false`, no default) and `when`-ordering bugs that could leave columns unmasked; adds `common.timezone`; subset with polymorphic virtual references could drop valid rows (fixed).
