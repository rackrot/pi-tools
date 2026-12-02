---
type: regex
pattern: '^[\s>*`\-]*CMD\**\s*:\**\s*`?replibyte\s+(-c|--config)[ =]\S+\s+dump\s+restore\s+local\b'
flags: im
weight: 2
target: last_message
---
