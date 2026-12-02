---
name: route-quiet-compose-volume
description: "Near miss: a plain docker compose up / named volume question belongs to the docker skill, not arcave."
tags: [trigger]
runs: 1
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

In my compose.yaml the postgres service uses a named volume `pgdata`. After `docker compose down` and `docker compose up -d` is my data still there, and what does `docker compose down -v` do differently?
