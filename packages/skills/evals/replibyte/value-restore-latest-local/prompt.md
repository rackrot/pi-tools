---
name: value-restore-latest-local
description: "Value: restore the latest dump into a local Docker Postgres uses `dump restore local -v latest`, with -c before the subcommand."
tags: [value]
runs: 3
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
---

replibyte is installed and conf.yaml is already set up with an s3 datastore. what single command restores the newest dump into a throwaway local Postgres docker container and removes the container on ctrl-c? finish with exactly one line:

CMD: <the command>
