---
"@clarusjs/deploy": patch
---

cPanel: a `%` in a `_headers` value is written to `.htaccess` as mod_headers' literal `%%`, instead of a format code that made every page under the rule answer 500 (#2052).
