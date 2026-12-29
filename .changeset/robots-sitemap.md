---
"clarusjs": patch
---

robots.txt's `Sitemap:` line points at the site's address under a CDN base, not the CDN host; a page with `<meta name="robots" content="none">` is left out of the sitemap as a `noindex` one is, and a commented-out robots meta doesn't drop a page (#1957).
