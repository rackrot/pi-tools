# Prioritising findings

Score each finding on three questions, then sort.

| Factor | Question | Scale |
| --- | --- | --- |
| Impact | How many important pages or how much conversion value does it touch? And does it block indexing? | 3 blocks indexing of key pages / site-wide; 2 weakens many pages; 1 minor or few pages |
| Effort | How long to fix and to verify? | S: hours; M: days; L: weeks or cross-team |
| Confidence | Is the evidence direct? | Confirmed / likely / unverified |

## Ordering
1. Impact 3 first, regardless of effort (nothing else matters if pages are not indexable).
2. Within a tier, S before M before L.
3. Low-confidence items go to a "validate" list with the exact check that would confirm them.

## Typical impact-3 issues
Site-wide `noindex`, robots.txt disallow of the whole site or key directories, canonical pointing to the wrong URL, redirect loops, key templates returning errors or empty rendered HTML, a staging host indexed or the production sitemap pointing to staging.

## Typical impact-2
Duplicate titles across a template, wrong canonicals on a subset, missing internal links to important pages, a thin template, slow LCP on high-traffic templates, hreflang errors.

## Typical impact-1
Missing alt text on decorative images, slightly long titles, absent Open Graph tags.

Keep the list short: the top five to ten decide the work; park the rest.
