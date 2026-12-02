---
name: value-subset-config
description: "Value: a Postgres subset config keeps 20% of orders with a passthrough table, using strategy_name random and strategy_options.percent."
tags: [value]
runs: 3
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
---

write the source section of a replibyte conf.yaml for postgres (connection from $DATABASE_URL) that keeps about 20% of public.orders along with related rows, and copies the table public.countries in full. just the yaml in one code block.
