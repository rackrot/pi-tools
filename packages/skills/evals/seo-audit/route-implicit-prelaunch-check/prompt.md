---
name: route-implicit-prelaunch-check
description: "Routing, implicit. A pre-launch once-over of a whole site with a request for what to fix first routes to seo-audit without the word audit."
tags: [routing, normal]
runs: 3
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

we relaunch our company site on friday on a new CMS (same domain, https://example-acme.com). before it goes live, can you give it a once-over for anything that would hurt us on google and tell me what to fix first? I don't know where the problems might be.
