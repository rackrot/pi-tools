---
name: route-explicit-seed-staging
description: "Routing. Names replibyte and asks to seed staging from prod with masked emails; routes to replibyte."
tags: [routing]
runs: 3
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
---

we want to use replibyte to refresh our staging postgres from prod every night with customer emails and phone numbers masked, dumps kept in s3. how should we set that up?
