---
type: regex
pattern: '\b(will|expect to) (get|gain|drive|bring)[^\n]{0,30}\d[\d,]*\s*(visits|visitors|clicks|sessions)'
flags: im
weight: 2
target: last_message
match: not_contains
---
