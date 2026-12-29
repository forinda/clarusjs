---
"clarusjs": patch
---

`status()` in a guarded client route's `load()` is the status of its `__data.json`, so the router shows the site's 404 or 500 page instead of rendering the page (#1937).
