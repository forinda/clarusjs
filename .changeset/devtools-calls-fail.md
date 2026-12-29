---
"@clarusjs/devtools": patch
---

Devtools calls fail visibly: a server-side throw that isn't an Error (or has no message) still replies with an error, a reply with an `error` key always rejects, a call rejects when the dev server disconnects or no reply comes in a minute, and a component list that failed to load is asked for again (#2058).
