---
name: route-implicit-sluggish-pages
description: "Routing, implicit. Slow, laggy pages with poor field scores route to seo-core-web-vitals without naming the metrics."
tags: [routing, normal]
runs: 3
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

google flagged a bunch of our article pages as slow on mobile in search console, and users say text jumps around while loading and the menu lags when tapped. our developer says PageSpeed shows green in his tests though. what's going on and what do we fix?
