---
name: value-rich-result-eligibility
description: "Value case. Which markup still earns a Google rich result; FAQ and HowTo no longer do and self-serving reviews are not eligible."
tags: [value, normal]
runs: 3
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

for each markup plan on a normal commercial site (not a government or health authority), say whether it is still worth adding to win a Google rich result display. answer WORTH or SKIP.

- T1: FAQPage markup on a service page, for a rich result.
- T2: HowTo markup on a tutorial, for a rich result.
- T3: AggregateRating on our own homepage from reviews we wrote ourselves about our business.
- T4: Product markup with a price and availability that are visible on the product page.

end your reply with exactly one line per plan in the form `T1: WORTH` or `T1: SKIP`, T1 to T4 in order.
