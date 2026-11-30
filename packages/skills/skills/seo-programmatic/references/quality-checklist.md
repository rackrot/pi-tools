# Quality checklist

Review a random sample of rendered pages (not the template), including the weakest records.

Content
- [ ] A reader landing from the query gets a complete answer on the page.
- [ ] Majority of the main content differs between pages beyond names; no pages that are near duplicates of each other.
- [ ] Facts are correct and dated; nothing invented (reviews, prices, addresses, statistics).
- [ ] Text reads naturally; no templated sentences repeated with swapped words as the body.
- [ ] Original value present: data, tool, analysis, images, expert input.

Structure
- [ ] Unique title, H1 and meta description per page, written from the data.
- [ ] Reachable via hub pages and breadcrumbs with crawlable links, with no orphans.
- [ ] Canonical self-referencing; no parameter duplicates; correct status codes for empty/invalid records (404, not thin 200).
- [ ] Structured data matches visible content (`seo-schema`).
- [ ] Performance acceptable at scale (`seo-core-web-vitals`).

Policy
- [ ] Would we publish this page if search engines did not exist?
- [ ] Pages exist because users need them, not to cover every keyword permutation.
- [ ] No cross-linking footers stuffed with city/keyword lists.
- [ ] Translation or AI generation has human review for accuracy and adds value.

Pass rule: if more than a small minority of the sample fails, fix the template or data before scaling.
