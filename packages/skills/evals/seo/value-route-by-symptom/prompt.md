---
name: value-route-by-symptom
description: "Value case. Each SEO request mapped to the skill or reference the router names for it; a bare model invents its own taxonomy."
tags: [value, normal]
runs: 3
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

for each of these requests, name the single SEO skill or reference file that should handle it.

- T1: Search Console says 800 URLs are "Crawled - currently not indexed" and we suspect the canonicals.
- T2: we want to rank for "plumber in <town>" and our Google Business Profile has inconsistent name/address/phone across directories.
- T3: our store has filter URLs by colour, size and price that spawn thousands of parameter pages.
- T4: we plan 4,000 "<tool A> vs <tool B>" comparison pages from a spreadsheet.
- T5: the PageSpeed report shows INP failing on mobile.

end your reply with exactly one line per request in the form `T1: <name>`, using only one of these names: seo-audit, seo-technical, seo-core-web-vitals, seo-schema, seo-content, seo-programmatic, seo-geo, local, ecommerce, links, monitoring.
