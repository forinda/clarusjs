---
'clarusjs': patch
---

`clarusjs/navigation`: in browsers without the Navigation API, `currentUrl` and `searchParams` now follow the page's own `history.pushState()` and `history.replaceState()` instead of going stale (#1227). The two methods are wrapped only when the Navigation API is missing.
