# LCP

Break LCP into four parts and find which is largest: **time to first byte**, **resource load delay** (time before the LCP resource starts downloading), **resource load duration**, **element render delay**. Fix the biggest part.

## Identify the element
PageSpeed/Lighthouse "Largest Contentful Paint element", or DevTools Performance > Timings. Usually a hero image, a heading text block, or a video poster. It can differ between mobile and desktop.

## Causes and fixes
| Dominant part | Typical causes | Fixes |
| --- | --- | --- |
| TTFB | Slow server/database, no caching, redirects, distant origin | Full-page or edge caching, CDN, faster backend queries, remove redirect hops, `Cache-Control`, HTTP/2 or 3 |
| Load delay | Image discovered late (set by JS, CSS background, lazy-loaded) | Put the LCP image in the HTML as `<img>`/`<picture>`, remove `loading="lazy"` from it, `fetchpriority="high"`, preload if not otherwise discoverable |
| Load duration | Large file, slow network, competing requests | Right-size and compress, AVIF/WebP, responsive `srcset`/`sizes`, serve from CDN, reduce competing downloads |
| Render delay | Render-blocking CSS/JS, client-side rendering, web-font swap, hidden until script runs | Inline critical CSS, defer non-critical JS, SSR/static output, `font-display`, preload key font, avoid hiding content behind JS |

Also: avoid carousels whose first slide loads late, avoid large unoptimised hero video, keep third-party scripts off the critical path.
