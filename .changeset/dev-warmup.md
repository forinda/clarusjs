---
'clarusjs': patch
---

`vite dev` loads the server entry and the pages it imports as soon as it listens, so the first page opened after "ready" doesn't wait for that compile (the docs site: 4.2 s to 0.4 s). Nothing is rendered and no `load()` runs before a request.
