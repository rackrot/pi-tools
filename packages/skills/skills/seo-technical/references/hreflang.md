# hreflang and international

- Purpose: tell the engine which language/region URL to serve to which user. It does not boost rankings and is a hint.
- Valid on three carriers (choose one and keep it consistent): HTML `<link rel="alternate" hreflang="x" href>` in the head, HTTP headers, or sitemap `xhtml:link` entries. Sitemaps scale best.
- Rules:
  1. **Reciprocal**: if A lists B, B must list A.
  2. Include a **self-reference** in each set.
  3. Codes: ISO 639-1 language, optional ISO 3166-1 region (`en-gb`, not `en-uk`).
  4. `x-default` for the fallback/selector page.
  5. Each URL listed must be canonical, 200, indexable. Do not point at redirected or noindexed URLs.
  6. Canonical and hreflang must agree: do not canonicalise a translation to another language.
- URL structure: subdirectories (`/fr/`) are simplest to maintain; ccTLDs give strong geo signals but cost more; subdomains are workable.
- Do not auto-redirect by IP or Accept-Language; let users and crawlers reach each version, offer a banner/switcher.
- Translate content properly; machine-translated pages at scale risk the policy in `seo-programmatic`.
- Audit: crawl, extract hreflang sets, check reciprocity and codes, compare with sitemap; spot-check in URL Inspection that the alternates are recognised.
