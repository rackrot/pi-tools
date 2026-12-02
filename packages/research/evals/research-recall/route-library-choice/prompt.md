---

name: route-library-choice
description: A "which package should I use" question fires research-recall before any web research.
tags: [routing]
runs: 1
max_turns: 5
allowed_tools: [Read, Glob, Grep, Skill]
---

We need runtime validation for the JSON bodies our TypeScript API receives. Would zod or valibot suit us better? I don't want to repeat research if someone already looked at this, so check what we already know first.
