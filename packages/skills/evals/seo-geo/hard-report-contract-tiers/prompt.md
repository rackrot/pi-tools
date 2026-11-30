---
name: hard-report-contract-tiers
description: "Hard value case. GEO review tags each recommendation Documented, Plausible or Unverified, includes a crawler access table with the robots line, a measurement plan, and treats a supplied statistic as unverified."
tags: [value, hard]
runs: 3
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
---

review our AI-search readiness. robots.txt is:

```
User-agent: *
Allow: /

User-agent: ClaudeBot
Disallow: /
```
Our CMO says "a study showed adding FAQ schema boosts ChatGPT citations by 340%" and wants llms.txt as the top priority. We want to remain citable in ChatGPT/Claude/Perplexity search and are fine opting out of training. Give the GEO review.
