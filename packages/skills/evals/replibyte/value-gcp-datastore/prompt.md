---
name: value-gcp-datastore
description: "Hard value: a GCS datastore uses flat gcp.access_key and gcp.secret (not a credentials block) plus a required region."
tags: [value]
runs: 3
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
---

replibyte datastore block for Google Cloud Storage, bucket `acme-dumps`, region `europe-west1`, HMAC key in $GS_ACCESS_KEY and secret in $GS_SECRET. yaml only, one code block.
