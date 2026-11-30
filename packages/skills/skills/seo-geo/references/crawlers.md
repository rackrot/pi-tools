# AI crawlers and robots.txt

Verified against vendor pages in this session (OpenAI, Anthropic, Perplexity, Google). User agents and policies change: re-check the vendor page before editing production.

| Operator | User agent | Purpose (per vendor) | Effect of blocking |
| --- | --- | --- | --- |
| OpenAI | `OAI-SearchBot` | Surfaces sites in ChatGPT search | Not shown in ChatGPT search answers (may still appear as a navigational link) |
| OpenAI | `GPTBot` | Content that may train foundation models | Signals exclusion from training |
| OpenAI | `ChatGPT-User` | User-initiated actions | See OpenAI's page for robots.txt applicability |
| Anthropic | `Claude-SearchBot` | Improves search result quality | Not indexed for Claude search; may reduce visibility there |
| Anthropic | `Claude-User` | Fetches pages when a user asks | Prevents retrieval for user queries |
| Anthropic | `ClaudeBot` | Collects content that may train models | Signals exclusion from training |
| Perplexity | `PerplexityBot` | Surfaces and links sites in Perplexity search; stated not used for foundation-model training | Not surfaced in Perplexity results |
| Perplexity | `Perplexity-User` | User-requested fetches; stated to generally ignore robots.txt | robots.txt generally not honoured |
| Google | `Googlebot` | Search, including AI Overviews and AI Mode | Removes from Search: not a useful choice |
| Google | `Google-Extended` | robots.txt token limiting use for training and grounding of certain generative AI products | Per Google: not a ranking signal, does not affect Search inclusion |
| Google | `GoogleOther` | Generic non-Search crawls | Does not affect Search |

Google also offers a Search Console control over use of content for grounding in AI features on Search/Discover, and preview controls (`nosnippet`, `data-nosnippet`, `max-snippet`) that apply to AI Overviews and AI Mode text use. Check the current Google page "Control how your content is used for generative AI".

## Example: allow search/citation, opt out of training
```
User-agent: OAI-SearchBot
Allow: /

User-agent: Claude-SearchBot
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: GPTBot
Disallow: /

User-agent: ClaudeBot
Disallow: /

User-agent: Google-Extended
Disallow: /
```
Whether to opt out of training is a business decision, not an SEO one: present options and let the owner choose.

## Checks
- robots.txt groups: a bot obeys the most specific matching `User-agent` group, so a bare `User-agent: *` rule does not apply to a bot with its own group.
- CDN/WAF bot-protection or "block AI bots" toggles can block crawlers regardless of robots.txt. Test with each user agent string against key URLs, and verify vendor published IP ranges before allowlisting; do not trust the UA string alone.
- Allow changes can take about a day to take effect, per vendor statements for OpenAI and Perplexity.
- Content behind login/paywall is not available to citation crawlers; consider the preview/paywall markup trade-off with the business.
- Server logs show who actually visited; report by agent and status code.
