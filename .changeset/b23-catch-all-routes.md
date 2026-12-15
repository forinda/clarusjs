---
"clarusjs": minor
---

New: catch-all routes (#1347). A page or endpoint file named `[...name]` as the last segment of its path answers that folder's paths at any depth, with `params.name` the decoded rest joined with `/` (`src/pages/docs/[...slug].tscl` answers `/docs/a/b` with `slug: 'a/b'`); `[[...name]]` also answers the folder itself, with `''`. A literal segment beats `[param]`, which beats `[...name]`, which beats `[[...name]]`. `entries()` lists prerendered catch-all pages as `{ slug: 'a/b' }`.
