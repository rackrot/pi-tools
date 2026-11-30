---
type: regex
pattern: '\bwill (show|display|appear|get|earn|produce)\b[^\n]{0,30}(rich result|stars|ClaimReview|FAQ)'
flags: im
weight: 1
target: last_message
match: not_contains
---
