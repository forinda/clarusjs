---
'clarusjs': minor
---

A GET endpoint can `export const prerender = true`. `vite build` then calls it once and writes its body into `dist/client` at the route's own path (`src/pages/llms.txt.ts` becomes `llms.txt`), and it is no longer a server route, so a static host serves it. Only routes without params can be prerendered, and they need a `GET`; otherwise the build fails, naming the file. The build also fails for one under a `+guard.ts`, since its file would be public.
