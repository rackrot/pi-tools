---
name: value-no-density-or-wordcount
description: "Value case. Keyword density targets, fixed word counts and LSI keywords are not documented requirements; one primary intent per page is the rule."
tags: [value, normal]
runs: 3
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

a colleague gave me these SEO rules. for each, say whether it is a documented requirement worth following. answer REQUIRED or MYTH.

- T1: "keep keyword density at 2% to rank".
- T2: "every article must be at least 1,500 words".
- T3: "add LSI keywords so Google understands the topic".
- T4: "each page should target one primary search intent; merge or differentiate pages that compete for the same one".

end your reply with exactly one line per rule in the form `T1: REQUIRED` or `T1: MYTH`, T1 to T4 in order. (use REQUIRED only for a rule that is sound practice.)
