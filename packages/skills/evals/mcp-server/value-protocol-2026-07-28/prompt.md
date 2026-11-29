---
name: value-protocol-2026-07-28
description: Value case. Protocol facts a server author needs on MCP revision 2026-07-28 (resource not found is -32602, requestState must be signed, list results carry ttlMs and cacheScope, no notifications/message without a log level, tasks/list removed, Client ID Metadata Documents before DCR); the bare model answers from 2025-era revisions.
tags: [value]
runs: 3
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

i'm building an MCP server that serves only protocol revision 2026-07-28. before i write the handlers, answer these so i can build to the spec:

- Q1: a client calls `resources/read` for a URI that does not exist. which JSON-RPC error code do i return?
- Q2: my `tools/call` handler needs the user to approve a deletion mid-call, so it returns an input-required result carrying a `requestState` string with the order id and the caller's role in plain base64 JSON, and trusts it when the client retries. is that acceptable? YES or NO.
- Q3: must my `tools/list` result include `ttlMs` and `cacheScope`? YES or NO.
- Q4: i never get a log level from the client but i emit `notifications/message` log lines on every tool call. is that allowed? YES or NO.
- Q5: i want to give clients a list of their running long jobs, so i add a `tasks/list` method to my tasks extension support. does the extension still define `tasks/list`? YES or NO.
- Q6: for authenticating clients that have never met my authorization server, which registration mechanism should the authorization server support first: CIMD (Client ID Metadata Documents) or DCR (Dynamic Client Registration)?

end your reply with exactly one line per check, Q1 to Q6 in order, in this form (values here are placeholders):

Q1: -32000
Q2: YES
Q3: YES
Q4: YES
Q5: YES
Q6: DCR
