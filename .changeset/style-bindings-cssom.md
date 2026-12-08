---
'clarusjs': patch
---

Style bindings (`[style]`, `[style.x]`) work under a Content-Security-Policy whose `style-src` has no `'unsafe-inline'` (#898). The browser now writes them through `el.style.cssText`, which such a policy doesn't block, and applies each once when the island attaches, since the server's `style=""` attribute is not applied under that policy.
