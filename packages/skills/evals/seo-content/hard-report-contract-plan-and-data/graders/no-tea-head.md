---
type: regex
pattern: '^[^\n]*\"tea\"[^\n]*(priority\**\s*:\**\s*(high|1)|first)'
flags: im
weight: 1
target: last_message
match: not_contains
---
