# Rendering, pagination, images

## JavaScript sites
Crawlers fetch HTML, queue rendering, then index the rendered DOM. Problems appear when critical content or links depend on late or user-triggered JS.
Checks:
- Compare `curl -s` HTML with the rendered DOM (URL Inspection > view rendered page, or a headless browser). Title, canonical, robots meta, main copy and links should exist in rendered output, ideally already in the initial HTML.
- Links must be `<a href>` to real URLs; click handlers and hash-only routes are not reliably followed.
- Do not rely on the rendered page changing the canonical or noindex: conflicting initial vs rendered directives are unpredictable. A noindex in initial HTML may stop rendering entirely.
- Avoid blocking JS/CSS/API endpoints in robots.txt.
- Soft-404 in single-page apps: serve a real 404 status for unknown routes, or inject noindex.
- Prefer server-side rendering or static generation for content pages. "Dynamic rendering" (serving bots a prerendered copy) is a workaround, not a recommended long-term setup.
- Content on tabs or accordions is fine if it is in the DOM on load; content that loads only after interaction or scrolling a bot never does is missed. Test lazy loading with a tall viewport.

## Pagination
Each page: self-referencing canonical, unique URL (`?page=2` or `/page/2/`), plain link navigation. Google no longer uses `rel=prev/next`. "View all" pages are fine for small sets. Infinite scroll needs paginated URL fallbacks.

## Images
- `<img src alt>` (or `<picture>`) in HTML; CSS backgrounds are not indexed as images.
- Descriptive alt, readable filenames, stable URLs, fast responsive formats (AVIF/WebP with fallback), explicit width/height, `loading="lazy"` below the fold only (never on the LCP image).
- Image sitemap or structured data when discovery is hard. Do not block image URLs in robots.txt if images should appear in image search.

## Structured data timing
JSON-LD injected by JS is read only after rendering. See `seo-schema`.
