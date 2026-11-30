# Measuring AI visibility

Direct, reliable measurement is limited. Say so, and combine imperfect views.

1. **Google**: AI Overviews and AI Mode traffic counts toward the Search Console Performance report, "Web" search type, and is not broken out separately (Documented). Watch clicks and impressions for informational queries over time.
2. **Referrals**: in analytics, segment sessions whose referrer or `utm_source` identifies AI products (for example chatgpt.com, perplexity.ai, and others that appear). Referrers are inconsistent and some visits arrive with none; treat as a floor.
3. **Server logs**: count requests per AI user agent and status code; confirm via published IP ranges.
4. **Prompt sampling**: fix a list of 20 to 50 representative prompts, run them on chosen engines on a schedule, record whether the site is cited, which URL, and which competitors. Responses vary by run, user, and location: report as dated samples, not rates with false precision. Record engine, mode, prompt, date.
5. **Outcome metrics**: leads, brand search volume, conversions from landing pages that attract AI referrals.

Do not publish a single "AI visibility score". Avoid statistics about AI search share unless the primary source is linked and recent.
