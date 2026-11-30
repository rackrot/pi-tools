---
name: seo-core-web-vitals
description: "Diagnoses and fixes Core Web Vitals (LCP, INP, CLS) using field data first and lab data second, with per-metric causes and fixes. Use when PageSpeed Insights, Lighthouse or the Search Console Core Web Vitals report shows failing or slow pages, someone asks to improve page speed, LCP, interaction latency, INP (which replaced FID in March 2024) or layout shift, or field and lab scores disagree. Not for crawling and indexing faults (seo-technical), a whole-site review (seo-audit) or general accessibility."
---

# Core Web Vitals

Three user-experience metrics, assessed at the **75th percentile** of real page loads, separately for mobile and desktop.

| Metric | Measures | Good | Needs improvement | Poor |
| --- | --- | --- | --- | --- |
| LCP Largest Contentful Paint | Loading: when the main content renders | <= 2.5 s | <= 4 s | > 4 s |
| INP Interaction to Next Paint | Responsiveness across the visit | <= 200 ms | <= 500 ms | > 500 ms |
| CLS Cumulative Layout Shift | Visual stability | <= 0.1 | <= 0.25 | > 0.25 |

INP replaced First Input Delay as a Core Web Vital in March 2024; FID is no longer a vital. Thresholds are web.dev's published ranges, assessed at the 75th percentile of page loads: LCP good <= 2.5 s, poor > 4.0 s; CLS good <= 0.1, poor > 0.25; INP good <= 200 ms, poor > 500 ms.
These are a page-experience signal among many; improving them helps users and will not by itself guarantee ranking gains. Never promise a position.

## Workflow

1. **Get field data first.** Search Console Core Web Vitals report (groups of similar URLs), PageSpeed Insights "Discover what your real users are experiencing" (CrUX), or your own RUM. Field data is what is assessed. Low-traffic URLs may have none; fall back to origin-level data and say so.
2. **Pick the failing metric and template** with the most traffic. Fix templates, not single URLs.
3. **Reproduce in lab**: Lighthouse or PageSpeed (throttled mobile), and DevTools Performance for INP/CLS culprits. Lab data explains causes but cannot see real devices, networks, or interactions; it may disagree with field data.
4. **Diagnose with `references/lcp.md`, `references/inp.md` or `references/cls.md`.**
5. **Change one thing, re-measure in lab, then wait for field data.** CrUX uses a trailing 28-day window, so field improvement shows gradually.
6. **Report** before/after with the measurement source and date.

## Evidence rules

- Always say whether a number is field or lab, mobile or desktop, and the date range.
- Do not call a metric fixed from a single Lighthouse run; run several and prefer field confirmation.
- Cite the specific element (LCP element selector, layout-shifting node, the long task or event handler) behind each cause.
- Third-party tags are a frequent cause; name them from the request waterfall rather than guessing.

## Report format

```markdown
**CWV: <site/template>** (field: <source, range, device>)
| Metric | p75 field | Status | Lab (repro) |
1. **<Cause>** on <template>. Evidence: <element/trace>. Fix: <change>. Expected metric: <LCP/INP/CLS>. Effort: <S/M/L>.
**Re-measure**: <plan>
```

## References

- `references/lcp.md`, `references/inp.md`, `references/cls.md`, `references/sources.md`.
