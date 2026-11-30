---
name: route-negative-pages-at-scale
description: "Near miss: generating thousands of city pages from a dataset belongs to seo-programmatic, not seo-content."
tags: [routing, normal]
plugins: [seo-content, seo-programmatic]
runs: 3
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

we have a spreadsheet of 2,500 towns with population, average rent and distance to our depots. we want a landing page for every town for our removals company, generated from one template. how should we set that up?
