---
name: value-wasm-s3-compatible
description: "Hard value: a MinIO datastore needs aws.endpoint.custom, and a custom transformer needs transformer_name custom-wasm with transformer_options.path."
tags: [value]
runs: 3
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
---

replibyte config please. datastore is a self-hosted MinIO at https://minio.internal:9000, bucket `dumps`, keys in $MINIO_KEY and $MINIO_SECRET. also we have our own compiled transformer at ./tx/iban.wasm for column `iban` in public.accounts. give the datastore block and the transformers block as yaml in one code block.
