---
"clarusjs": patch
---

On a client route, rows an island adds to a row template (a `<slot>` in its `@for`) render the page's fill, not the slot's fallback. The browser renders the page there, so the island takes the fill from the page instead of loading the fill's module (#1263).
