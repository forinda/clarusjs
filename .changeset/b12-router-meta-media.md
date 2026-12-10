---
'clarusjs': patch
---

Client routes: a `<meta name>`'s `media` is part of its key after a client navigation too, so a page's light and dark `theme-color` both stay instead of collapsing into one (follow-up of #1188, as the server does).
