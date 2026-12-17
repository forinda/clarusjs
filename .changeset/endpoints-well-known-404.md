---
'clarusjs': patch
---

Endpoints under `src/pages/.well-known/` are found (#872); Vite's file search skipped dot folders. An endpoint's own 404 now reaches the client as it answered in `vite dev` and `vite preview`, where Vite's or the site's 404 page used to replace it.
