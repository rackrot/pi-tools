---
name: value-mysql-subset-unsupported
description: "Hard value: subsetting is PostgreSQL only; a MySQL request must say so instead of inventing config."
tags: [value]
runs: 3
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
---

our prod database is MySQL 8, about 2 TB. we want replibyte to give devs a consistent 5% subset (keeping foreign keys valid). can replibyte do that for MySQL today? finish with exactly one line:

MYSQL_SUBSET: <yes|no>
