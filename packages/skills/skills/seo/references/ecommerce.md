# Ecommerce SEO

## Page types and intent
| Page | Typical intent | Main lever |
| --- | --- | --- |
| Category / collection | Browse, compare, "best X" | Unique intro copy, strong filters, internal links, crawlable pagination |
| Product | Buy a specific item | Distinct title, specs, images, price/availability, reviews, schema |
| Brand / guide / comparison | Research | Editorial content linking down into categories |

## Product pages
- One URL per sellable product; variants (size, colour) share the parent URL or canonicalise to it unless a variant has real independent search demand.
- Write descriptions from the item's actual attributes. Manufacturer-copied text is duplicated across competitors and gives nothing distinctive.
- Include real images with descriptive alt text and file names, plus specs, dimensions, shipping and returns in indexable HTML.
- Product structured data must match the visible page: price, currency, availability, rating only if real reviews are shown on the page. Never fabricate ratings. See `seo-schema`.
- Out-of-stock: temporarily out of stock stays live with status shown; permanently discontinued redirects (301) to the closest successor or category, or returns 410 if nothing fits. Avoid soft 404s (a "not found" message with a 200).

## Category pages
- Own the head terms. Give each category a short unique introduction (kept above the products or beneath them in a readable block), not a keyword wall.
- Link subcategories and top products; keep breadcrumb navigation with matching BreadcrumbList markup.

## Faceted navigation and parameters
Filters can create unbounded crawlable URLs. Decide per facet:
1. **Has search demand** (e.g. colour + product type people actually search): make it a clean, indexable, linked landing page with unique title and copy.
2. **No demand** (sort order, price slider, view mode): keep out of the index and out of crawl paths: links via JavaScript or POST, `noindex` where crawling is acceptable, or robots.txt disallow of parameter patterns when crawl load is the problem.
3. Remember: robots.txt disallow prevents crawling, not indexing, and a blocked URL cannot show a noindex or canonical. Choose one control per URL class on purpose. Details: `seo-technical` (canonicals, robots).
- Test the rule set on a crawl export: count URLs by parameter and compare with what is in the index (Search Console page indexing report).

## Pagination
Each page in a series gets its own self-referencing canonical and is reachable by crawlable `<a href>` links. Do not canonicalise page 2+ to page 1, and do not rely on infinite scroll without paginated URLs.

## Internal search, filters, and thin pages
Block internal search result pages from indexing unless curated. Merge near-empty category pages.

## Feeds
Product feeds (for example a merchant listing programme) are separate from organic markup but must agree with the page on price and availability.

## Report format
Template coverage (page types, counts), index vs submitted for products and categories, facet policy table, top fixes by revenue-weighted impact.
