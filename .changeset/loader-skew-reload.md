---
'clarusjs': patch
---

An island whose code fails to load while the browser is online (a tab opened before a deploy, the old chunk deleted) reloads the page once, to the new build, instead of staying dead. Once per URL per tab session, so a chunk that's really missing doesn't reload forever. A held submit, or a click in a form or a link, is still replayed natively instead (the form posts, the link goes); offline, the held event is replayed as before.
