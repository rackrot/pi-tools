---
name: route-negative-ai-citation
description: "Near miss: getting mentioned by ChatGPT and Perplexity belongs to seo-geo, not seo-schema."
tags: [routing, normal]
plugins: [seo-schema, seo-geo]
runs: 3
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

when I ask ChatGPT or Perplexity for the best invoicing tools for freelancers, our product never gets mentioned but two competitors do. how do we get cited by them, and do we need to change anything about how those AI crawlers see our site?
