---
type: regex
pattern: '"image"\s*:\s*"?https?://'
flags: im
weight: 2
target: last_message
match: not_contains
---
