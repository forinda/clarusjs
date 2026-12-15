---
'clarusjs': patch
---

Fragment navigation and the client router no longer follow a redirect on their own requests (a page's `index.frag.html`, a client route's `__data.json`). A guard that redirects one, even to another origin such as a sign-in provider, now loads the page normally, unreported: no `onNavigateError` for an ordinary sign-in redirect, no stray request to the provider, and no fetch of the redirect's target for nothing (#1543).
