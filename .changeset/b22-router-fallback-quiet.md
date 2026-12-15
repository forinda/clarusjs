---
"clarusjs": patch
---

Client routes: a client route whose `__data.json` the server answers with an error under 500 (a missing page) loads normally without firing `navigateerror`, so `onNavigateError()` no longer reports it, as for fragment navigation (#1493). A first render still shows the site's 404 page for a missing page, and its 500 page otherwise.
