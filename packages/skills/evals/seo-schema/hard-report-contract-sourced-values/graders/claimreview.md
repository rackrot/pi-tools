---
type: regex
pattern: 'ClaimReview[^\n]{0,200}(phased out|no longer|retired|deprecated|not (shown|supported|eligible))|(phased out|no longer|retired|deprecated)[^\n]{0,120}ClaimReview'
flags: im
weight: 3
target: last_message
---
