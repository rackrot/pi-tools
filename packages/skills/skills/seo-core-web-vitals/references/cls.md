# CLS

CLS sums unexpected layout shifts (grouped in session windows; the largest window counts). Shifts within about 500 ms after a user input are excluded.

## Find the shifts
Lighthouse "Avoid large layout shifts", DevTools Performance > Layout Shifts track, or the Layout Instability API / `web-vitals` attribution in the field for the shifted node.

## Causes and fixes
| Cause | Fix |
| --- | --- |
| Images/video/iframes with no reserved size | `width`/`height` attributes or CSS `aspect-ratio` |
| Ads, embeds, banners injected late | Reserve a fixed slot (min-height) using the largest likely size; do not collapse empty slots above content |
| Web fonts swapping and reflowing text | `font-display: swap` or `optional`, preload key fonts, size-adjust/fallback metrics matching |
| Content inserted above existing content (cookie bars, promos) | Insert below the fold, overlay with fixed positioning, or reserve space |
| Animations using layout properties | Animate `transform`/`opacity` only |
| Client-rendered content with skeletons of the wrong size | Match skeleton to final dimensions |

Also check bfcache eligibility (shifts and loads on back/forward navigation): avoid `unload` handlers and `Cache-Control: no-store` on pages where it is not needed.
