---
name: route-negative-slow-pages
description: "Near miss: a request about slow pages and LCP/INP scores belongs to seo-core-web-vitals, not the seo router."
tags: [routing, normal]
plugins: [seo, seo-core-web-vitals]
runs: 3
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

our product pages feel sluggish on phones, PageSpeed says LCP is 4.8s and Search Console lists a few hundred URLs as "poor" for INP. what is actually causing this and how do we get them into the green?
