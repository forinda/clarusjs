---
'clarusjs': patch
---

Fragment navigation keeps the new page's stylesheet order (#824): a stylesheet not loaded yet is inserted before the next one the page links, rather than at the end of `<head>`, so the cascade matches a normal load. The page's own `<link>` is moved in, so its other attributes (such as `media`) are kept.
