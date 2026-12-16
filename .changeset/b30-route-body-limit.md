---
'clarusjs': minor
---

An endpoint's own body limit may be above the site's: `defineHandler({ bodyLimit })`, or `export const config = { bodyLimit }` in a plain endpoint's file, is the limit the dev server, `vite preview` and `clarusjs serve` apply to that route; other routes keep the site's (#1609).
