---
name: hard-route-unknown-traffic-drop
description: "Hard routing case. Traffic fell with no known cause and several areas (redesign, new posts, speed) are suspects: start at the router or the audit, not a specialist that bets on one cause."
tags: [routing, hard]
plugins: [seo, seo-audit, seo-technical, seo-content, seo-core-web-vitals]
runs: 3
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

organic traffic to our recipe site is down about 35% since early spring. nothing obvious: we redesigned a few templates, added a batch of new posts, and I've heard the pages got slower. I haven't looked at anything in Search Console yet and I don't know where to start. no files to attach, just tell me what to fix first and how to find it.
