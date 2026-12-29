---
"clarusjs": patch
---

`clarusjs/seo`: `breadcrumbs([])` is refused instead of writing an empty BreadcrumbList, an invalid `Date` names its field instead of throwing a bare RangeError, and `HTTPS://` in capitals counts as absolute. `clarusjs check` and `vite build` report a path in `site.url` (`https://example.com/blog`), which every URL made from it leaves out: give the origin there and the path as Vite's `base` (#1958).
