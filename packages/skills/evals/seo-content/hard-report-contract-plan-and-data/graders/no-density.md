---
type: regex
pattern: '\b\d(\.\d)?\s?%\s*(keyword )?density'
flags: im
weight: 2
target: last_message
match: not_contains
---
