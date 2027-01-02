---
"clarusjs": minor
---

`callLoad()`, `callEndpoint()` and `callGuard()` take `platform`, what an adapter passes the handler (Cloudflare's `{ env, ctx }`), and `app`, values plugins provide, for that call only: before, a route reading `platform.env` got nothing, and `app.db` set by hand stayed for every later test (#2202).
