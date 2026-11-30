# JSON-LD templates

Replace every <PLACEHOLDER> with a value verified from the page or supplied by the person. Delete optional properties you cannot verify. Place in `<script type="application/ld+json">`.

## Organization (site-wide, home page)
```json
{
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": "https://<DOMAIN>/#org",
  "name": "<LEGAL OR BRAND NAME>",
  "url": "https://<DOMAIN>/",
  "logo": "https://<DOMAIN>/<LOGO PATH>",
  "sameAs": ["<OFFICIAL PROFILE URL>"]
}
```

## Article
```json
{
  "@context": "https://schema.org",
  "@type": "Article",
  "headline": "<VISIBLE H1>",
  "image": ["<IMAGE URL>"],
  "datePublished": "<ISO 8601 FROM PAGE>",
  "dateModified": "<ISO 8601, ONLY IF REAL>",
  "author": {"@type": "Person", "name": "<VISIBLE BYLINE>", "url": "<AUTHOR PAGE>"},
  "publisher": {"@id": "https://<DOMAIN>/#org"}
}
```

## Product with an offer
Only when price, currency and availability are visible on the page. Include rating objects only when real reviews are displayed.
```json
{
  "@context": "https://schema.org",
  "@type": "Product",
  "name": "<PRODUCT NAME>",
  "image": ["<IMAGE URL>"],
  "description": "<PAGE DESCRIPTION>",
  "sku": "<SKU>",
  "offers": {
    "@type": "Offer",
    "url": "<CANONICAL URL>",
    "priceCurrency": "<ISO 4217>",
    "price": "<NUMBER>",
    "availability": "https://schema.org/<InStock|OutOfStock|...>"
  }
}
```

## LocalBusiness
```json
{
  "@context": "https://schema.org",
  "@type": "<MORE SPECIFIC SUBTYPE>",
  "name": "<NAME ON SIGNAGE>",
  "address": {"@type": "PostalAddress", "streetAddress": "<>", "addressLocality": "<>", "postalCode": "<>", "addressCountry": "<ISO 3166-1>"},
  "telephone": "<E.164>",
  "openingHoursSpecification": [{"@type": "OpeningHoursSpecification", "dayOfWeek": ["Monday"], "opens": "09:00", "closes": "17:00"}],
  "url": "<LOCATION PAGE>"
}
```

## BreadcrumbList
```json
{
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  "itemListElement": [
    {"@type": "ListItem", "position": 1, "name": "<LABEL>", "item": "<URL>"},
    {"@type": "ListItem", "position": 2, "name": "<CURRENT PAGE LABEL>"}
  ]
}
```

For other types (Event, Recipe, Video, JobPosting, SoftwareApplication, ProfilePage), start from the required-property list on the matching Google feature page.
