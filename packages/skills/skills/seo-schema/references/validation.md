# Validation

1. **Syntax**: parse the JSON (a trailing comma or smart quote breaks the whole block). Use a JSON linter.
2. **Schema Markup Validator** (validator.schema.org): checks vocabulary correctness for any type.
3. **Rich Results Test**: checks Google feature eligibility and renders the page, so it shows JS-injected markup. Use "code" mode for drafts and URL mode after deploy.
4. **Content match**: read the visible page and confirm every marked value appears on it.
5. **Search Console**: after deploy, watch the matching Enhancements/rich result report and Performance report by search appearance. Fixed errors need "Validate fix" and re-crawl time.
6. **Regression**: add the template's markup to the recurring checks in the `seo` monitoring reference (type present, key properties not empty).

Common errors: missing required property, wrong type for a value (price as text with currency symbol), relative URLs, duplicate conflicting blocks from plugin plus theme, markup for content that is not on the page, dates not in ISO 8601.
