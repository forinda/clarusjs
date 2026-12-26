---
'clarusjs': patch
---

`vite dev` loads the server entry as soon as it listens, so the first page opened after "ready" doesn't wait for that compile (the docs site: 4.2 s to 0.4 s). Pages still compile when first asked for. Nothing is rendered and no `load()` runs before a request.
