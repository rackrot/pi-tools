---
name: hard-report-contract-sourced-values
description: "Hard value case. Schema output must give the source of every value, list unverified values omitted, name a validation step, and use eligibility wording; FAQ/ClaimReview/sitelinks types are not sold as rich-result wins."
tags: [value, hard]
runs: 3
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
---

we publish fact-check articles at factcheck.example. Plan the structured data for an article page. Visible on the page: headline "Does vinegar cure colds?", author Maria Ortiz, published 12 March 2025, verdict "False". We'd love ClaimReview rich results, FAQPage rich results, and the sitelinks search box. The page has no author bio page, no image, and the modified date isn't shown. Give me the JSON-LD and the plan.
