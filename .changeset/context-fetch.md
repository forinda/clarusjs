---
'clarusjs': minor
---

`load()`, guards and endpoints get `fetch` on their context. It answers the site's own URLs in process: the request goes through `handle()`, the guards and the endpoint, with the visitor's `Cookie` and `Authorization` headers, and counts as same-origin for the cross-site check when the request it serves came from the site itself (otherwise it carries that request's Origin and Referer and is marked cross-site). On a page built once, it sends no credentials. A relative URL is the site's own, and any other origin goes to the global `fetch`. A chain more than ten requests deep fails, so an endpoint that fetches itself can't loop. The visitor leaving aborts its inner requests too.
