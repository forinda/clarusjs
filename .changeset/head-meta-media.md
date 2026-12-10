---
'clarusjs': patch
---

Head tags: a `<meta name>`'s `media` is part of its key, so a light and a dark `theme-color` (in `head.tags`, a layout or a page's `<cl-head>`) are both kept instead of collapsing into one (#1188). A page's tag replaces only the one with the same name and `media`; one without `media` replaces only the one without.
