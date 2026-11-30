# HTTPS, security headers, mobile

## HTTPS
- Valid, unexpired certificate covering all hostnames; every http URL 301s to https; HSTS (`Strict-Transport-Security`) once stable.
- No mixed content (http images/scripts on https pages). Canonicals, sitemaps and hreflang use https.
- HTTPS is a light ranking signal; the practical value is user trust and avoiding browser warnings.

## Security headers (hygiene, not ranking)
`Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, framing control (`frame-ancestors`). Roll out CSP in report-only first. Hacked-site indicators (injected spam links/pages, cloaked content) appear in Search Console "Security issues": treat as incident response.

## Mobile-first indexing
The mobile version is what is indexed. Ensure equal content, meta tags, structured data and links on mobile; do not hide primary content; same robots rules; lazy-loaded content loads without interaction; responsive design is the recommended pattern. Avoid separate m. sites where possible; if present, use bidirectional `rel=alternate`/`canonical`.

## Interstitials
Avoid intrusive popups covering the main content on arrival from search. Cookie and legal notices and reasonable banners are fine.
