---
'clarusjs': patch
---

The dev server parses an endpoint file again only once it changes, when it rewrites `.clarusjs/endpoints.d.ts` on a save (#1604). The docs say the dev OpenAPI document is reachable on your network under `vite --host`.
