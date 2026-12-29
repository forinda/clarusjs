---
"@clarusjs/deploy": patch
---

cPanel: a `_redirects` target with percent-escapes (`/my%20page`) reaches `Location` as written: `%` and `$` are escaped from mod_rewrite's back-references and the target isn't encoded again (#2053).
