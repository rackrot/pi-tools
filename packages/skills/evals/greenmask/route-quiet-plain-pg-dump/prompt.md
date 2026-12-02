---
name: route-quiet-plain-pg-dump
description: "Near miss: a plain pg_dump and pg_restore of a database onto a new server, with no anonymization, masking or subsetting; greenmask must not load."
tags: [routing]
runs: 1
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

we're moving our PostgreSQL 15 database to a new server and I want an exact copy, nothing changed. what's the pg_dump command to produce a compressed custom-format backup, and the pg_restore command (with parallel jobs) on the new host? the role names are the same on both hosts.
