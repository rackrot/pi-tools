---

name: route-save-findings
description: A request to save finished package research fires research-record.
tags: [routing]
runs: 1
max_turns: 5
allowed_tools: [Read, Glob, Grep, Skill]
---

We just finished comparing zod 4.1 and valibot 1.0 for validating our API bodies: zod has the larger ecosystem and better error messages, valibot is smaller for the browser bundle. Sources were zod.dev and valibot.dev. Save this so we don't have to research it again next time.
