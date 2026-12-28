---
"@clarusjs/theme-docs": minor
---

Every page in a section gets a `BreadcrumbList` (JSON-LD, from `clarusjs/seo`'s `breadcrumbs()`) beside its `TechArticle`, when `siteUrl` is set: the section, the page's sidebar group (at the group's first page) and the page, at the site's address. A section's own page has none. `trail(sections, path, title)` in `nav.ts` gives the same steps.
