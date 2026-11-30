---
name: hard-report-contract-plan
description: "Hard value case. Programmatic plan follows the contract (demand evidence, data source and licence, unique value, gate results, staged rollout with stop conditions, risks) on a defensible dataset, and does not forecast traffic."
tags: [value, hard]
runs: 3
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
---

we run a bike-hire marketplace with a real database of 1,200 rental shops: verified address, hours, prices per bike type, and 8,000 genuine customer reviews. People search "bike rental in <town>" (Search Console shows that shape already gets impressions on our home page). We want a page per town (about 400 towns have 2+ shops). Plan it.
