---
name: route-negative-accessibility-score
description: "Near miss: general accessibility review of a page is explicitly out of scope for seo-core-web-vitals and belongs to accessibility-review."
tags: [routing, normal]
plugins: [seo-core-web-vitals, accessibility-review]
runs: 3
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

before we ship the checkout page can you check it for accessibility problems? contrast on the pay button, whether the form works with a screen reader, focus order and so on. here's the markup in checkout.html if you want to read it.
