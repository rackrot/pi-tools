---
name: route-negative-slow-lcp
description: "Near miss: slow LCP and INP scores belong to seo-core-web-vitals, not seo-technical."
tags: [routing, normal]
plugins: [seo-technical, seo-core-web-vitals]
runs: 3
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

Lighthouse gives our landing page a 38 on mobile, LCP 5.2s. the hero image is a 2MB jpeg and there are three tracking scripts. how do I get this under the "good" threshold?
