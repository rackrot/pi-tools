---
name: value-remote-restore-keep-data
description: "Hard value: remote restore wipes the target by default; `destination.wipe_database: false` prevents it."
tags: [value]
runs: 3
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
---

we restore a replibyte dump into a shared staging Postgres that has extra tables we added ourselves. by default will `dump restore remote` clear the existing schema first, and what yaml key stops that? finish with exactly two lines:

WIPES_BY_DEFAULT: <yes|no>
KEY: <destination key name>
