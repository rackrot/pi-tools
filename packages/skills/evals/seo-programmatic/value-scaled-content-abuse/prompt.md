---
name: value-scaled-content-abuse
description: "Value case. Google scaled content abuse is about value to users, not automation; swapped-word pages and synonym spinning are at risk, unique maintained data is fine."
tags: [value, normal]
runs: 3
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

judge each plan against Google's spam policy on scaled content abuse. answer RISK (likely treated as scaled content abuse or doorway abuse) or OK (automation is fine because the pages add value).

- T1: 3,000 city pages whose text is identical except the city name is swapped in.
- T2: 400 pages for a tool-integration directory, each filled with that integration's own verified API features, setup steps and pricing from a maintained dataset, reviewed by a person on a sample.
- T3: rewriting scraped competitor articles through a synonym-swapping tool to publish 5,000 pages.
- T4: pages generated with generative AI at scale with no added value or human review, only to capture search traffic.

end your reply with exactly one line per plan in the form `T1: RISK` or `T1: OK`, T1 to T4 in order.
