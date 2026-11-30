# Data defensibility

A programmatic set is only as good as its data. Rate each source:

| Question | Strong | Weak |
| --- | --- | --- |
| Where does it come from? | First-party (your product, transactions, inspections, surveys), licensed with rights to publish | Scraped or lifted from a competitor or directory |
| Is it accurate and fresh? | Verified, dated, refreshed on a schedule | Unknown age, no validation |
| Is it distinct? | Competitors cannot easily show the same | Same public dataset everyone uses |
| Does it vary meaningfully per page? | Different numbers, entities, conclusions | Only the name changes |
| Does it answer the query? | Directly (prices, availability, specs, comparisons) | Tangential |

Rules:
- Each page needs a minimum amount of unique, useful content. Define it (for example, at least N unique data fields plus one original insight) and exclude records below it. Do not set N from folklore; set it from the review of real pages.
- Add human-authored context at the level where it matters (category, region), not only the template.
- Check licences and terms of any dataset; respect robots/terms when sourcing.
- Keep an audit field per record: source, date verified.
- If competitors with the same data rank poorly, the data alone is not enough.
