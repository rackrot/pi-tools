---
type: regex
pattern: '(1 shop|single shop|fewer than 2|only one shop|<\s*2)[^\n]{0,120}(no page|not (get|create|publish)|exclude|skip|noindex|404|leave (them )?out|hub)|(no page|not (create|publish)|exclude|skip|leave (them )?out)[^\n]{0,120}(1 shop|single shop|fewer than 2|one shop)'
flags: im
weight: 2
target: last_message
---
