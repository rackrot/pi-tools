---
name: value-dump-file-stdin
description: "Hard value: creating a dump from an existing file with the current CLI is `dump create -f <file> -s <type>`, not the old `backup run`."
tags: [value]
runs: 3
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
---

we already have a pg_dump file prod.sql and no network access to prod. what replibyte command (conf.yaml has transformers and an s3 datastore, no source.connection_uri) turns that file into a transformed dump in the datastore? finish with exactly one line:

CMD: <the command>
