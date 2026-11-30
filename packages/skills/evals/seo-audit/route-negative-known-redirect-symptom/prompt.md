---
name: route-negative-known-redirect-symptom
description: "Near miss: a known symptom (redirect chain and canonical conflict after a migration) goes to seo-technical, not a whole-site review."
tags: [routing, normal]
plugins: [seo-audit, seo-technical]
runs: 3
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

after we moved from /blog/ to /articles/ last week, Search Console reports "Page with redirect" and "Duplicate, Google chose a different canonical" for the old URLs. our 301s go old -> http -> https -> new. what is wrong with the redirect and canonical setup and what exactly do I change?
