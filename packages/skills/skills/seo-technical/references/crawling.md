# robots.txt, sitemaps, crawl budget

## robots.txt
- Lives at the host root (`/robots.txt`) per protocol, host and port; subdomains need their own.
- Should return 200. A 404 means "no restrictions". Persistent 5xx can cause the engine to pause crawling the site, so keep it reliable.
- Rules: `User-agent`, `Disallow`, `Allow`, `Sitemap`. Longest matching path wins. Google does not support `crawl-delay`. Google enforces a 500 KiB limit; content after it is ignored. Google generally caches robots.txt for up to 24 hours (longer if it cannot be refreshed, e.g. timeouts or 5xx), so rule changes are not instant.
- Never disallow CSS, JS or images needed to render pages.
- Do not use it to keep a page out of search results: use `noindex` (crawlable) or authentication.
- Test with Search Console's robots.txt report or a parser library before deploying; diff against the live version.

## XML sitemaps
- List only canonical, indexable, 200 URLs. Max 50,000 URLs or 50 MB (52,428,800 bytes) uncompressed per file; split with a sitemap index (an index may list up to 50,000 sitemaps).
- `<lastmod>` is useful only if accurate (the last meaningful change). `priority` and `changefreq` are ignored by Google.
- Reference sitemaps in robots.txt and submit in Search Console. Use image/video sitemaps where those assets are important and not discoverable otherwise.
- Sitemap vs indexed counts: a gap is a signal to inspect, not automatically a fault.
- An HTML sitemap is optional and helps navigation, not indexing.

## Crawl budget
Matters mainly for very large (hundreds of thousands of URLs) or fast-changing sites. Wasteful crawl sources: faceted/parameter URLs, infinite calendars, session IDs, duplicate hosts, soft 404s, redirect chains, slow servers. Fix by removing the URL sources, consolidating, returning proper status codes (404/410), and keeping the server fast. Check Search Console Crawl stats (response time, status mix, file types) and server logs for what bots actually request.

## Crawler verification
User-agent strings are spoofable. Verify claimed Googlebot by reverse DNS (host must be googlebot.com, google.com or googleusercontent.com) plus a forward DNS lookup back to the same IP, or the published IP ranges, before trusting log data. Related: `seo-geo` for AI crawlers.
