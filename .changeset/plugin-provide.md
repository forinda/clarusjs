---
'clarusjs': minor
---

Plugins can give the app values it reads anywhere on the server (experimental): `ctx.provide.server(module)` and `ctx.provide.request(module)` name maker modules whose default export maps each key to its maker. The app reads them with `import { app, useLocals } from 'clarusjs/server'`: `app.<key>` is made once for the process, `useLocals().<key>` once per request, each on first read. `useLocals()` returns the current request's locals anywhere on the server (the same object `load()`, guards and `handle()` get). Two plugins providing one key stop the server, naming both.
