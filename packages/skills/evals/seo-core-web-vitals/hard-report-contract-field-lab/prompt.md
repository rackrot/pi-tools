---
name: hard-report-contract-field-lab
description: "Hard value case. CWV report must state field vs lab and device for each number, name the cause element, give effort and a re-measure plan that accounts for the 28-day CrUX window."
tags: [value, hard]
runs: 3
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
---

Product pages on mobile: PageSpeed Insights field data (CrUX, last 28 days, origin-level because few URLs have enough traffic) shows LCP p75 4.4 s. Lab Lighthouse mobile run gives LCP 2.1 s. The LCP element in lab is `img.hero` which is in the HTML with `fetchpriority` unset and `loading="lazy"`. TTFB p75 in the field is 1.9 s. Why do they disagree and what should we do? Give the report.
