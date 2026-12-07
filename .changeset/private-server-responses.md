---
'clarusjs': patch
---

Server route responses (pages, fragments, and redirects from `load()`, guards and `handle()`) and any response that sets a cookie now carry `Cache-Control: private, no-store` unless they set their own `Cache-Control`, so a shared cache can't serve one visitor's page to another. Endpoint responses get the same default only when the request carried a `Cookie` or `Authorization` header and the response sets no `Cache-Control`. Prerendered pages are unchanged.
