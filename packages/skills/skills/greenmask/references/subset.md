# Subset conditions

Source: https://www.greenmask.io/docs/greenmask/database_subset (plus https://www.greenmask.io/docs/greenmask/configuration, `dump` section).

`subset_conds` is a list of SQL conditions on a table entry under `dump.transformation`, combined with `AND`. Greenmask builds joins and recursive queries from the introspected foreign keys so related tables stay consistent. It does not optimise them.

```yaml
transformation:
  - schema: person
    name: businessentity
    subset_conds:
      - 'person.businessentity.businessentityid IN (274, 290, 721, 852)'
```

Rules and behaviour (from the page):

- Name the column as `schema.table.column`. An unqualified name gives `ERROR: column reference "id" is ambiguous`.
- A table is filtered only if it has a condition or references (by FK or virtual reference) a filtered table. Otherwise it is dumped whole.
- Nullable FKs get `LEFT JOIN`; rows with NULL in the reference are kept unless you exclude them in the condition.
- Circular references are resolved with recursive queries. If any record in the chain fails the condition, it is excluded together with its parent records, so a too-narrow condition can return nothing (the docs' employees example: ids 1,2,3 gives empty, 1,2 works). Limit: in one strongly connected component only one group of cycle vertices is resolvable (stated for v0.2b2).
- Virtual references (`dump.virtual_references`) declare FK-like links that have no constraint: `schema`, `name`, `references[]` with `schema`, `name`, `columns[]` (each `name` or `expression`), optional `not_null` (true gives `INNER JOIN`), and `polymorphic_exprs[]` for type-column links (cannot be `not_null`).
- Use cases listed: scale down, migrate some records, anonymize specific records, catch up another instance (restore with `--restore-in-order`).
- `query` on a subset table is replaced by the generated query.

Debug: `greenmask dump --log-level=debug` prints the generated SQL; run it in psql. Slow: add indexes on filter columns or dump from a replica.
