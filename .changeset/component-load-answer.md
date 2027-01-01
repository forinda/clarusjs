---
'clarusjs': patch
---

A layout's `+layout.load.ts` or a component's `.load.ts` that can return a `Response` (`error(404)`, `redirect()`) is now a `clarusjs check` error in that file (#2145). Only a page's own `load()` answers a request: a layout's answer was a 500, and only on the pages under it with no `load()` of their own, so it could look right for months. The server's message for it now says the same, and points to a `+guard.ts`.
