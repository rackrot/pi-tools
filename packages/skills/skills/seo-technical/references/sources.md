# Sources

Ideas and structure were studied from these open-source skill collections; all text here is original.

- claude-seo (AgriciDaniel), MIT: https://github.com/AgriciDaniel/claude-seo
- marketingskills (Corey Haines), MIT: https://github.com/coreyhaines31/marketingskills
- web-quality-skills (Addy Osmani), MIT: https://github.com/addyosmani/web-quality-skills
- semrush/skills, Apache-2.0: https://github.com/semrush/skills
- opc-skills (ReScienceLab), Apache-2.0: https://github.com/ReScienceLab/opc-skills

Primary documentation consulted for facts: Google Search Central (developers.google.com/search), web.dev.

Verified (primary sources):
- robots.txt: 500 KiB limit, crawl-delay unsupported, cache up to 24 hours: https://developers.google.com/search/docs/crawling-indexing/robots/robots_txt
- Sitemap limits 50MB uncompressed / 50,000 URLs; sitemap index (up to 50,000 sitemaps) per https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap and https://www.sitemaps.org/protocol.html. Neither source states that indexes cannot be nested, so that claim was removed.
- Googlebot verification (reverse DNS, domain check, forward DNS; or published IP ranges): https://developers.google.com/search/docs/crawling-indexing/verifying-googlebot
