---
name: route-negative-organization-jsonld
description: "Near miss: writing Organization JSON-LD with logo and sameAs belongs to seo-schema, not seo-geo."
tags: [routing, normal]
plugins: [seo-geo, seo-schema]
runs: 3
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
---

please write the JSON-LD Organization markup for our homepage: name "Acme Tools", logo at https://acme.example/logo.png, and social profiles on LinkedIn (https://linkedin.com/company/acme-tools) and X (https://x.com/acmetools). then tell me how to validate it.
