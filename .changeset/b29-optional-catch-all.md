---
'clarusjs': patch
---

An optional catch-all param (`[[...path]]`) may be left out: `api()` and `href()` no longer require it, and `routes.d.ts` types it `path?: string` (#1599).
