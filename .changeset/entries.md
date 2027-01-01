---
'clarusjs': minor
---

New `entries` option for other server-side programs, such as a job worker or a CLI (#2153). `clarusjs({ entries: { worker: 'src/jobs/worker.ts' } })` makes `vite build` write `dist/server/worker.mjs` beside the page server. It is built as the page server is (your aliases and plugins), with every view registered, so `render()`, `renderDocument()` and `renderText()` from `clarusjs/views` work in it. The env contracts are checked before it runs. A bad name or a missing file fails the build, and `clarusjs check` reports it. A file in a page folder gets a warning.
