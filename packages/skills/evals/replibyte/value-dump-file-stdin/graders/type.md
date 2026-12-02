---
type: regex
pattern: '^[\s>*`\-]*CMD.*(-s|--source_type|--source-type)[ =]postgres(ql)?\b'
flags: im
weight: 2
target: last_message
---
