---
name: value-inp-replaced-fid
description: "Value case. INP replaced FID in March 2024, good thresholds, and the 75th percentile; the bare model often still lists FID."
tags: [value, normal]
runs: 3
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

quick CWV facts for our report. answer each.

- T1: which responsiveness metric is currently one of the three Core Web Vitals, INP or FID?
- T2: is a page with INP of 250 ms at the 75th percentile GOOD, NEEDS-IMPROVEMENT or POOR?
- T3: is LCP of 3.1 s at the 75th percentile GOOD, NEEDS-IMPROVEMENT or POOR?
- T4: is CLS of 0.3 at the 75th percentile GOOD, NEEDS-IMPROVEMENT or POOR?

end your reply with exactly four lines: `T1: INP` or `T1: FID`, then `T2: GOOD`, `T2: NEEDS-IMPROVEMENT` or `T2: POOR`, and the same form for T3 and T4.
