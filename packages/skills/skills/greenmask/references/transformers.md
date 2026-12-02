# Transformers

Sources (all under https://www.greenmask.io/docs/greenmask/built_in_transformers): `/` , `/standard_transformers`, `/transformation_engines`, `/transformation_condition`, `/dynamic_parameters`, `/transformation_inheritance`, `/standard_transformers/{replace,set_null,hash,hashed_password,masking,cmd}`, `/advanced_transformers`. Per-transformer parameters: run `show-transformer NAME`; the docs page for each is `/standard_transformers/<snake_case_name>`.

Names are case-sensitive PascalCase. There is no `Nullify`; use `SetNull`.

## Pick by need

| Need | Transformer |
| --- | --- |
| Clear a nullable column | `SetNull` (warns on NOT NULL) |
| Constant | `Replace` (`column`, `value`, `keep_null` default true, `validate` default true) |
| Opaque but stable token | `Hash` (`function` md5, sha1, sha256, sha512, sha3-224, sha3-254 (=SHA3-256), sha3-384, sha3-512; `salt`, `max_length`); text/varchar only; NULL kept |
| Mask with `*` | `Masking` (`type`: default, password, name, addr, email, mobile, tel, id, credit, url, postcode); text types; NULL kept |
| Test logins | `HashedPassword` (bcrypt of one known password; `password` via `resolve_env: true`; `bcrypt_variant` 2a/2b/2y, `per_row_salt` default false; pgcrypto `crypt()` only understands `2a`) |
| Fake email, name, phone, address, URL, IP, MAC, etc. | `RandomEmail`, `RandomPerson`, `RandomPhoneNumber`, `RealAddress`, `RandomURL`, `RandomIp`, `RandomMac`, ... (list below) |
| Keep numbers or dates plausible | `NoiseInt`, `NoiseFloat`, `NoiseNumeric`, `NoiseDate` (shifts within a ratio) |
| Random in a range | `RandomInt`, `RandomFloat`, `RandomDate`, `RandomString` (`min_length`, `max_length`, `symbols`), `RandomChoice` (`values`) |
| Map known values | `Dict` |
| Regex rewrite | `RegexpReplace` |
| JSON column | `Json` (advanced; `delete`/`set` operations) |
| Whole-row or cross-column logic | `Template`, `TemplateRecord` (advanced, Go templates, custom functions) |
| Anything else | `Cmd` (external program over stdin/stdout; drivers `text`, `json`, `csv`; `timeout` default 2s; `executable`, `args`, `columns`) |

All standard transformers: Cmd, Dict, Hash, HashedPassword, Masking, NoiseDate, NoiseFloat, NoiseNumeric, NoiseInt, RandomBool, RandomChoice, RandomDate, RandomFloat, RandomInt, RandomString, RandomUuid, RandomLatitude, RandomLongitude, RandomUnixTimestamp, RandomDayOfWeek, RandomDayOfMonth, RandomMonthName, RandomYearString, RandomCentury, RandomCompany, RandomTimezone, RandomEmail, RandomUsername, RandomPassword, RandomDomainName, RandomURL, RandomMac, RandomIp, RandomWord, RandomSentence, RandomParagraph, RandomCCType, RandomCCNumber, RandomCurrency, RandomAmountWithCurrency, RandomPerson, RandomPhoneNumber, RandomTollFreePhoneNumber, RandomE164PhoneNumber, RealAddress, RegexpReplace, Replace, SetNull. Advanced: Json, Template, TemplateRecord.

## keep_null

`keep_null: true` leaves NULL as NULL; `false` generates a value for NULL rows too. Default is `true` for most transformers (incl. Replace, RandomEmail, RandomInt, RandomString, RandomDate), `false` for `RealAddress`. `Hash`, `Noise*`, `Masking`, `RegexpReplace` always keep NULL; `SetNull` always writes NULL; `RandomIp` always generates. A NOT NULL column that must be masked cannot use `SetNull`; use `Replace` or `Hash`.

## Engines and determinism

`engine: random` (default) differs every run. `engine: hash` is deterministic (SHA-3); set `GREENMASK_GLOBAL_SALT` (hex, keep secret) so values cannot be reversed. Hash engine does not guarantee uniqueness (docs say uniqueness support is under development), so a UNIQUE column can collide. Use the same engine and params on a PK and its FK columns to keep them aligned, or use `apply_for_references`.

## Conditions (`when`)

`when` is an `expr-lang/expr` boolean, on the table (before any transformer) or on one transformer. `record.col` is the typed value, `raw_record.col` the string; both show values already changed by earlier transformers. Null test: `record.col == null`. `1 == 1.0` is false. A missing column in `when` is not caught by `validate` without `--data`.

```yaml
- schema: purchasing
  name: vendor
  transformers:
    - name: Replace
      when: 'record.name == "test1"'
      params: { column: activeflag, value: "false" }
```

## Dynamic parameters

Most transformers accept `dynamic_params` to take a parameter from a column of the same row (earlier transformers' output is visible): `column`, `cast_to` (e.g. `UnixSecToDate`, `IntToBool`), `template`, `default_value`. Use it to satisfy cross-column constraints (hire date after birth date).

## Inheritance

- `apply_for_inherited: true` on a partitioned parent applies its transformers to all partitions and sub-partitions; a transformer defined on a partition runs last and wins.
- `apply_for_references: true` on a transformer propagates a PK transformation to FK columns referencing it. Needs a deterministic transformer with `engine: hash`. Supported: Hash, NoiseDate, NoiseFloat, NoiseInt, NoiseNumeric, RandomBool, RandomDate, RandomEmail, RandomFloat, RandomInt, RandomIp, RandomMac, RandomNumeric, RandomString, RandomUuid, RandomUnixTimestamp. `when` conditions are not inherited; avoid combining them.

## Verifying a choice

`validate --data --diff --diff-mode=summary` shows per column Changed / Unchanged / NULLs kept; a transformed column that kept over 90% of non-NULL values triggers a warning. Low-cardinality transformers (`RandomBool`, two-value `RandomChoice`) legitimately keep many; resolve those by hash.
