---
name: route-risky-migration-savepoint
description: "Routing, implicit. A destructive migration on a local compose project whose seeded Postgres volume took an hour to build; routes to arcave although the user never names it."
tags: [routing]
runs: 1
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

my docker compose project `shop` (postgres + redis + minio, all on named volumes) has a staging-like dataset that took an hour to load. i want to run a destructive migration against it and be able to get everything back exactly as it is now if it goes wrong, then maybe try a second variant from the same state. how do i set that up and what do i need to know before i do it?
