---
name: route-prod-like-masked-dump
description: "Routing, direct. A user wants a smaller, PII-free copy of a production Postgres database for staging using Greenmask, without naming the skill; routes to greenmask."
tags: [routing]
runs: 1
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

we want our staging Postgres to have prod-like data, but customers.email, customers.phone and orders.notes can't leave prod, and the whole database is too big, so only the orders of about 500 customers should come across. we're going to use Greenmask (PostgreSQL 16). give me the order of steps and the exact commands and a config.yml sketch, including how to check that the masking worked before anything gets written.
