---
"clarusjs": patch
---

The generated `routes.d.ts` and `views.d.ts` write optional members as `?: T | undefined`, so an app under `exactOptionalPropertyTypes` can pass a `string | undefined` to `href()`'s optional catch-all or to `render()`'s optional inputs and root attributes (it was TS2379) (#2253).
