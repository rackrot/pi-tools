---
name: route-implicit-mask-prod-copy
description: "Routing. No tool named: a config-driven masked prod-to-dev copy of a MongoDB database with a stored dump; routes to replibyte."
tags: [routing]
runs: 3
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
---

devs keep asking for a copy of our prod MongoDB that is safe to use locally. I'd like a tool that streams the dump, scrambles the email and phone fields on the way, stores the result in S3, and lets devs restore the latest one into a local docker container with one command. we use the OSS Qovery tool for this elsewhere, I forget the name. what's the setup?
