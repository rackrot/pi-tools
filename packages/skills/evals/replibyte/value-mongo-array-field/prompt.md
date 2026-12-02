---
name: value-mongo-array-field
description: "Hard value: masking emails inside an embedded array of documents needs the `contacts.$[].email` path syntax."
tags: [value]
runs: 3
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
---

our replibyte source is MongoDB, database `crm`, collection `accounts`. each document looks like {"name": "...", "contacts": [{"email": "...", "phone": "..."}, ...]}. give me the transformers block of conf.yaml that fakes every contact's email and phone across all array entries. yaml only, one code block.
