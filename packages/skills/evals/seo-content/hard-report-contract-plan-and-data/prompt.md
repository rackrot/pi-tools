---
name: hard-report-contract-plan-and-data
description: "Hard value case. Content plan follows the contract: states data used and gaps, maps queries to URLs with cannibalisation resolved, and uses Search Console data positions 5 to 30 first; no invented stats."
tags: [value, hard]
runs: 3
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
---

Content plan for tealeaf.example. Search Console export (last 90 days):
- "loose leaf tea gift": position 8, 1,900 impressions, page /gift-sets
- "tea gift set": position 12, 2,400 impressions, page /gift-sets
- "tea gift set": position 14, 800 impressions, page /blog/gifts-for-tea-lovers
- "how to brew oolong": position 27, 3,100 impressions, no dedicated page
- "tea": position 61, 40,000 impressions, page /
We have a writer for two pieces this quarter. No keyword tool. Plan it.
