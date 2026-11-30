---
name: hard-report-contract-redirect-chain
description: "Hard value case. Technical diagnosis report must follow the contract: symptom, root cause by layer with quoted proof, exact fix, re-run command, and what was not verified."
tags: [value, hard]
runs: 3
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
---

Search Console says "Page with redirect" and "Duplicate, Google chose a different canonical" for our old /blog/ URLs after moving to /articles/. I ran:

```
$ curl -sIL http://example.com/blog/tea
HTTP/1.1 301 Moved Permanently
Location: https://example.com/blog/tea
HTTP/2 301
location: https://example.com/articles/tea
HTTP/2 200
$ curl -s https://example.com/articles/tea | grep canonical
<link rel="canonical" href="https://example.com/blog/tea">
```
What's wrong and what exactly do I change? I have no access to URL Inspection from here.
