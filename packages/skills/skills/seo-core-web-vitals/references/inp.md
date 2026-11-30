# INP

INP reports (roughly) the worst interaction latency during a visit: input delay + event-handler processing + time to the next paint. Clicks, taps and key presses count; scrolling and hover do not.

## Find the slow interactions
- Field: CrUX/RUM, ideally with the `web-vitals` library's attribution build (event target, phase breakdown, long animation frames).
- Lab: DevTools Performance, interact with the page (open menus, add to cart, type in filters), look at the Interactions track and long tasks. Lighthouse alone does not measure INP (it reports Total Blocking Time as a proxy); use a user-flow/timespan run.

## Causes and fixes
| Phase | Causes | Fixes |
| --- | --- | --- |
| Input delay | Main thread busy at interaction time: long tasks, heavy hydration, third-party scripts | Split long tasks (`scheduler.yield()`/`setTimeout` chunks), defer or remove third parties, lazy-hydrate, workers for heavy compute |
| Processing | Expensive handlers, synchronous layout thrash, large state updates | Do the minimum before paint, debounce, avoid forced reflow, batch DOM writes, memoise, virtualise long lists |
| Presentation delay | Large DOM, expensive rendering/style recalculation, big layout changes | Reduce DOM size, `content-visibility: auto`, simplify selectors and layouts, avoid animating layout properties |

Give immediate visual feedback (spinner, pressed state) and run the heavy work after the next paint. Test on a mid-range Android device or a 4x CPU throttle; INP regressions are device-bound.
