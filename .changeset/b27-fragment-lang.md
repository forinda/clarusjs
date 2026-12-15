---
'clarusjs': patch
---

Fragment navigation now updates `<html lang>` and `dir` (#904): a page's fragment (`index.frag.html`) carries its `<html>` tag's `lang` and `dir`, and the navigator sets both on arrival, or clears them when the new page sets none. A site with pages in several languages, or right-to-left pages, no longer keeps the first page's language after a swap.
