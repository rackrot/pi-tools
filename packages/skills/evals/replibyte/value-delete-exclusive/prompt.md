---
name: value-delete-exclusive
description: "Hard value: dump delete modes are mutually exclusive (name | --older-than | --keep-last), so retention needs two separate commands, and --older-than only takes days."
tags: [value]
runs: 3
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
---

replibyte retention policy: delete dumps older than 30 days AND always keep at most the 10 newest. can I pass both `--older-than=30d` and `--keep-last=10` in one `dump delete` call? finish with exactly two lines:

ONE_CALL: <yes|no>
UNIT_FOR_OLDER_THAN: <the only unit older-than accepts, lowercase word>
