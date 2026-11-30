---
name: value-llms-txt-and-crawler-agents
description: "Value case. Google Search does not use llms.txt; per-agent robots.txt purposes (OAI-SearchBot search vs GPTBot training, Google-Extended not a Search signal) and group specificity."
tags: [value, normal]
runs: 3
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

answer each, using the current documented behaviour.

- T1: does Google Search use an llms.txt file to decide what to show in AI Overviews? YES or NO.
- T2: to stop OpenAI using our content for model training while staying citable in ChatGPT search, which user agent do we Disallow: GPTBot or OAI-SearchBot?
- T3: does blocking Google-Extended remove our pages from Google Search results? YES or NO.
- T4: robots.txt has `User-agent: *` with `Disallow: /private/` and a separate group `User-agent: GPTBot` with `Allow: /`. Does GPTBot obey the `Disallow: /private/` from the * group? YES or NO.

end your reply with exactly four lines in the form `T1: NO`, `T2: GPTBot`, `T3: NO`, `T4: NO`, each with your own answer after the colon.
