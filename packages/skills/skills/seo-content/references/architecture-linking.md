# Site architecture and internal linking

## Structure
- Group pages by topic. Prefer a shallow hierarchy: key pages within about three clicks of the home page.
- **Topic cluster**: a pillar page covering the topic broadly and linking to detailed cluster pages, each linking back and to relevant siblings. Build clusters around themes where you have real depth, not every keyword.
- URL structure mirrors hierarchy (`/category/topic/page`) only if it will stay stable. Do not restructure without a redirect map (`seo-technical` migrations).
- Breadcrumbs reflect the hierarchy.

## Internal links
- Use crawlable `<a href>` links with descriptive anchor text; avoid "click here" and avoid identical keyword-stuffed anchors.
- Link contextually from related body copy; navigation and footer links are not a substitute.
- Prioritise: link to important pages from high-traffic and high-authority pages; fix **orphans** (no internal links) and pages deeper than necessary.
- Keep link counts sensible per page; there is no fixed limit, but diluted, unhelpful link lists do not help readers.
- Fix broken internal links and links via redirects.

## Audit procedure
1. Crawl and export inlinks per URL, depth, anchor text.
2. List important URLs (revenue, leads, ranking targets) with few inlinks or deep depth.
3. Compare with sitemap to find orphans.
4. Propose specific source -> target links with anchor text, sorted by value.
5. After shipping, re-crawl and check Search Console impressions for the target pages.
