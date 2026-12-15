---
'clarusjs': minor
---

New: `beforeNavigate` hooks can answer. Return `false` to cancel, a URL to go there instead (a new navigation that replaces this one), nothing to go on, or a promise of one of these: a navigation clarusjs takes over (fragments, client routes) waits for it before fetching the next page, in a new `guarding` phase (`navigating` store, `<html data-cl-navigating="guarding">`). `nav.cancel()` still works. A browser hook is for the visitor, never protection: the server's guard decides (#1544).
