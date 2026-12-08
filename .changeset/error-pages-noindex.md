---
"clarusjs": patch
---

The 404 and 500 pages are no longer indexable: they get `<meta name="robots" content="noindex">` (unless they set their own `robots` tag) and no canonical link or `og:url`, which used to point every unknown URL's 404 page at `/404`. Being `noindex`, they also stay out of the sitemap.
