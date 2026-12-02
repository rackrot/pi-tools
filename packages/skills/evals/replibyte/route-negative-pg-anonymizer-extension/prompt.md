---
name: route-negative-pg-anonymizer-extension
description: "Near miss: PostgreSQL Anonymizer extension with SECURITY LABEL belongs elsewhere, not replibyte."
tags: [routing]
runs: 3
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
---

we run the postgresql_anonymizer extension and I want to add a masking rule so the phone column shows only the last 4 digits for the analyst role using SECURITY LABEL. what's the syntax?
