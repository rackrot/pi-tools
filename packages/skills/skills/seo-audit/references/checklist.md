# Audit checklist

## 1. Crawlability and indexing
- robots.txt reachable (200), not blocking CSS/JS/images or key sections; sitemap listed there.
- Sitemap(s): only canonical, indexable, 200 URLs; lastmod real; within size limits.
- Key pages return 200; no soft 404s; no long redirect chains; http and non-canonical host redirect to the canonical https URL.
- No stray `noindex` (meta or `X-Robots-Tag`) on pages that should rank; no `noindex` on URLs also blocked in robots.txt (the tag is never seen).
- Canonical tag present, absolute, self-referencing or pointing to the right duplicate.
- Search Console page indexing report: reasons for exclusion, counts versus sitemap.
- Important pages are reachable through crawlable `<a href>` links within a few clicks of the home page.

## 2. On-page
- One unique `<title>` per page describing the page; roughly the length that avoids truncation, front-loaded with the main topic. Length is a guide, not a rule.
- Meta description: written for the click, unique; treated as a suggestion, not a ranking input.
- One clear `<h1>`; headings follow the content outline.
- URL: readable, stable, lowercase, no session IDs.
- Images: descriptive alt text, sensible file names, modern formats, dimensions set.
- Open Graph/Twitter tags for sharing (not ranking).

## 3. Content
- Page matches the search intent of its target query; has information not just restated from competitors.
- Duplicate or near-duplicate pages consolidated; thin pages improved or removed.
- Authorship, dates, sources and contact details visible where trust matters. See `seo-content`.

## 4. Internal links and architecture
- Descriptive anchor text; no orphan pages (in sitemap but no internal links); breadcrumbs; hub pages link to children.

## 5. Mobile and experience
- Responsive, same content as desktop (mobile-first indexing), tap targets and font sizes usable, no intrusive interstitials.
- Core Web Vitals field data status: `seo-core-web-vitals`.
- HTTPS valid everywhere, no mixed content.

## 6. Structured data
- Types match visible content and are eligible for something: `seo-schema`.

## 7. International (if applicable)
- hreflang reciprocal and valid; language/region targeting consistent: `seo-technical`.

## 8. Off-site
- Search Console Links report summary; brand SERP (does it show the site's own results and profiles?); local profile if relevant: `seo` references.
