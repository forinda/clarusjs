---
'clarusjs': minor
---

New `csp` option: a Content-Security-Policy for the built site, written to `_headers` (#898). It allows `'self'` for everything, and every inline script and style in the built pages by its hash, so none of them needs `'unsafe-inline'`. `directives` replace a default's sources, and `reportOnly` reports violations without blocking. See the Deploy guide's Content-Security-Policy section.
