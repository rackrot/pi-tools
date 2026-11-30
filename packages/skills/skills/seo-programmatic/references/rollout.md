# Rollout and indexing

1. **Pilot**: publish a small batch (for example the top records by demand) with unique data. Submit a dedicated sitemap for the batch.
2. **Observe** for several weeks in Search Console: pages indexed vs submitted, "crawled - not indexed" share, impressions, clicks, engagement and conversion. Use the URL-prefix property or sitemap-level filter to isolate the set.
3. **Decide**: healthy indexing and engagement -> expand in measured steps; many pages not indexed or no impressions -> improve data and template, not volume.
4. **Crawl load**: keep the server fast; avoid generating infinite combinations (filters, calendar, search); link hubs to children with plain links; keep sitemap limited to indexable pages and accurate `lastmod`.
5. **Prune**: noindex or merge pages that never earn impressions after improvement; 301 to the best equivalent when a page is removed; 404/410 otherwise.
6. **Monitor**: scheduled checks of status, canonical, title uniqueness, and indexed counts (see `seo` monitoring).

Do not request indexing in bulk or ping tools as a substitute for quality. An index request is not a guarantee.
