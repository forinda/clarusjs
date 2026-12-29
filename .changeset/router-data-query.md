---
"clarusjs": patch
---

Client routes: the router asks for `<path>/__data.json` with the page's query (`?q=shoes`), so a guarded client route's `load()` sees `url.searchParams`, on the first render and on every navigation (#1935).
