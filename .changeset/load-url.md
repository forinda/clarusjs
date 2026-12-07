---
'clarusjs': minor
---

`load()`, component loaders and endpoints get `url`, the page's URL (#782), as guards already did. When fragment navigation or the client router asks for a page as `/index.frag.html` or `/__data.json`, `url` is still the page's (without that file, with the query), and so is `request.url` for a client route's data request now, as it is for fragments since #774. A route built once (static, or a client route's data) can read `url.pathname` but not its query, which it is built without: reading `url.search` or `url.searchParams` there is an error naming the route, as cookies and headers are.
