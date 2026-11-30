# Migrations

Applies to domain changes, HTTPS or host changes, CMS replatforms, URL restructures.

## Before
1. Crawl the old site: every URL, status, title, canonical, inlinks. Export top URLs by clicks (Search Console) and by backlinks.
2. Build a **redirect map**: old URL -> most relevant new URL, one hop, 301. Page to page, not everything to the home page. Merge to a category only if no equivalent exists.
3. Keep content, titles, headings, internal links and structured data equivalent unless the change is deliberate (changing too much at once makes causes undiagnosable).
4. Prepare on staging, blocked by authentication (not just robots). Ensure staging is never in the production sitemap or canonical.
5. Lower DNS TTL; record a baseline of rankings, traffic, indexed counts.

## Launch
- Deploy redirects together with the site. Update canonicals, hreflang, sitemap, internal links, structured data, robots.txt, analytics and Search Console properties (add the new domain; use the Change of Address tool for domain moves, for every variant).
- Immediately run: sample of old URLs -> check 301 to the right place; new URLs 200 and indexable; robots.txt not carrying staging rules; no stray noindex.

## After
- Submit new sitemap; keep old sitemap temporarily so changes are discovered.
- Watch Search Console daily for 2-4 weeks: indexing, crawl errors, 404s with backlinks, traffic by section.
- Keep redirects for as long as possible (at least a year; for domains, indefinitely if links persist).
- Fix 404s that had traffic or links; expect temporary fluctuation, and report it as such.
