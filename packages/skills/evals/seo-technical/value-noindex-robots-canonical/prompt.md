---
name: value-noindex-robots-canonical
description: "Value case. Combining robots.txt Disallow with noindex, and canonical with noindex, is contradictory; robots.txt blocks crawling not indexing."
tags: [value, normal]
runs: 3
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

for each setup, say whether the stated goal will work as intended. answer WORKS or BROKEN.

- T1: goal: remove /old-promo/ from Google. Setup: the page has `<meta name="robots" content="noindex">` and robots.txt also has `Disallow: /old-promo/`.
- T2: goal: remove /thank-you/ from Google. Setup: the page has `<meta name="robots" content="noindex">` and robots.txt allows crawling it.
- T3: goal: consolidate /shoes?sort=price into /shoes. Setup: the parameter page has `<link rel="canonical" href="https://example.com/shoes">` and `<meta name="robots" content="noindex">` together.
- T4: goal: consolidate /shoes?sort=price into /shoes. Setup: the parameter page has only `<link rel="canonical" href="https://example.com/shoes">` (a self-consistent duplicate of the same content).

end your reply with exactly one line per setup in the form `T1: WORKS` or `T1: BROKEN`, T1 to T4 in order.
