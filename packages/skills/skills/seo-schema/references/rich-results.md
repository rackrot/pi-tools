# Which types still earn rich results

Google's gallery changes; re-check developers.google.com/search/docs/appearance/structured-data/search-gallery before recommending. Status below was checked against Google Search Central documentation updates and the gallery.

## Supported in the gallery at the last check
Article, Breadcrumb, Carousel (with other types), Course list, Dataset, Discussion forum, Education Q&A, Employer aggregate rating, Event, Image metadata, Job posting, Local business, Math solver, Movie, Organization, Product, Profile page, Q&A, Recipe, Review snippet, Software app, Speakable, Subscription and paywalled content, Vacation rental, Video.
(Checked against the full gallery page, fetched in full: 25 features, ending at Video; this list matches it exactly. FAQ and HowTo are not in it.)

## Retired or restricted: do not sell these as rich-result wins
- **FAQ rich result**: deprecated 8 May 2026 (no longer shown from 7 May 2026) and no longer shown in Search; the documentation was removed. Earlier (2023) it was restricted to well-known government and health sites. FAQ markup may remain valid schema.org but earns no Google display. Do not add it for SEO.
- **HowTo rich result**: mobile display dropped August 2023 and desktop display ended 13 September 2023; deprecated. Do not add for SEO.
- **Phased out (announced June 2025)**: Book actions, Course info, ClaimReview, Estimated salary, Learning video, Special announcement, Vehicle listing. Other uses of the vocabulary are unaffected.
- **Sitelinks search box**: removed from Google Search from 21 November 2024; documentation removed. `WebSite` markup for site names is still supported.
- Review snippets: eligible only for specific item types (for example Book, Recipe, Movie, Product, Software app, Local business) and with genuine, visible reviews; self-serving reviews on your own organisation are not eligible.

## No special markup for AI features
Google states there is no special schema.org structured data needed to appear in AI Overviews or AI Mode. Keep markup matching visible text, for its normal purposes. See `seo-geo`.

## Still useful without a visual rich result
Organization (name, logo, sameAs links), WebSite, and BreadcrumbList help entity and site-name understanding; LocalBusiness helps local profile consistency. State these as clarity gains, not guaranteed features.

## Eligibility basics
Each feature has required and recommended properties and content-policy rules on its Google page: read that page for the type you are adding, check page-level requirements (for example a visible price for Product offers) and that the content is crawlable, not blocked, and indexable.
