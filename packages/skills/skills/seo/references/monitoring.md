# Monitoring and reporting

## Setup
- Verify the site in Search Console as a domain property (covers protocols and subdomains). Submit sitemaps.
- Analytics goals/conversions defined, so organic traffic is tied to outcomes.
- Keep a changelog (date, URL set, what changed): the key to explaining movements later.

## Weekly/monthly Search Console checks
1. **Performance**: clicks, impressions, CTR, average position by query, page, country, device. Compare equal periods (same weekdays; same period year over year for seasonality).
2. **Page indexing**: new "not indexed" reasons, sudden drops in indexed count, "crawled, currently not indexed" growth.
3. **Sitemaps** submitted vs indexed.
4. **Core Web Vitals** and **HTTPS/enhancement** reports for new failing groups (see `seo-core-web-vitals`, `seo-schema`).
5. **Manual actions** and **Security issues**.
6. URL Inspection for a sample of key templates (live test vs indexed version).

AI feature traffic is counted inside the normal Web search type in the Performance report; it is not separable there.

## Rank tracking
Pick a fixed keyword set by intent (brand, head, long tail), device, and location. Use positions as a trend, not a score: results are personalised and volatile. Track share of clicks from Search Console rather than a single rank.

## Traffic-drop triage
1. Confirm it is real: analytics vs Search Console, tracking tag changes, seasonality.
2. Segment: which pages, queries, countries, devices, brand vs non-brand.
3. Match the date to the changelog (deploys, migrations, robots/canonical/noindex edits, redirects) and to publicly announced search updates.
4. Check technical causes first: status codes, robots.txt, noindex, canonicals, rendering, server errors (`seo-technical`).
5. Only then consider content/quality or competitor causes (`seo-content`).

## Regression and drift checks
A scheduled crawl or script that records, for a list of key URLs: status, canonical, robots meta/X-Robots-Tag, title, H1, indexability, schema types, and robots.txt/sitemap hashes. Diff against the previous snapshot and alert on changes. After each deploy, run the same check on a staging list.

## Report format
One page: headline metric movement with the period, top gaining/losing pages and queries, issues opened/closed, changes shipped, next actions. Say what is correlation and what is demonstrated.
