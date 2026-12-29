---
"clarusjs": patch
---

Head merging: a tag's key comes from its real attributes only (`name=x` inside a `content="…"` no longer makes it another tag), `rel="Canonical"` is a canonical link like any other spelling, and a relative `og:image` resolves against the page's URL as a browser does (`img/a.png` on `/guide/intro` is `/guide/img/a.png`) (#1953).
