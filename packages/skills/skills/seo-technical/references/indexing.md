# Indexing signals

## Status codes
| Code | Meaning for search |
| --- | --- |
| 200 | Indexable if nothing else blocks it. Beware soft 404 (200 with "not found" copy): return 404/410. |
| 301/308 | Permanent move; consolidates signals to the target. Use for migrations and merges. |
| 302/307 | Temporary; origin may stay indexed. Do not use for permanent moves. |
| 404/410 | Gone; 410 slightly faster removal. Keep for truly deleted content. |
| 5xx / 429 | Server trouble; sustained errors reduce crawling. Use 503 with Retry-After for maintenance. |

Redirects: one hop to the final URL, no chains or loops, retain URL parameters only if meaningful, update internal links and sitemap to the target rather than relying on the redirect. Meta refresh and JS redirects work but are weaker than server redirects.

## Canonical
- `<link rel="canonical" href="https://...">` in the head, or an HTTP `Link` header (useful for PDFs).
- Absolute URL, same-content duplicates only, not in the body, one per page. Self-referencing canonicals on indexable pages are good hygiene.
- Do not combine canonical to another page with noindex: contradictory signals.
- Cross-domain canonical works for syndicated content you want to credit.
- Conflicts (canonical to a redirected, noindexed or non-200 URL; canonical chains) are common root causes of "duplicate, Google chose a different canonical".

## noindex and robots directives
- `<meta name="robots" content="noindex">` or `X-Robots-Tag: noindex`. Needs the page to be crawlable. Removal takes a recrawl.
- `nofollow`, `nosnippet`, `max-snippet`, `max-image-preview`, `data-nosnippet` control links and previews (including AI features' use of snippets).
- Pages behind a login are not crawled; put noindex on thin utility pages (cart, account, internal search, thank-you).

## Duplicates
Choose one version per content: protocol, host (www vs bare), trailing slash, case, parameters, print/AMP variants, tag archives. Enforce with redirects, then canonicals as a backstop.

## Index status reasons (Search Console)
- *Crawled - currently not indexed*: usually quality/duplicate; improve or merge, do not just resubmit.
- *Discovered - currently not indexed*: not yet crawled; check internal links, server speed, crawl demand.
- *Duplicate, Google chose a different canonical*: compare the chosen URL with yours.
- *Blocked by robots.txt / noindex / 404 / soft 404 / redirect error*: fix the stated cause.
Use the URL Inspection live test to see what the crawler sees now; "Request indexing" is a nudge, not a guarantee.
