---
'clarusjs': minor
---

On Cloudflare, a `load()`, a guard and an endpoint get the Worker's `env` (bindings: R2, KV, D1, variables) and `ctx` as `platform`. The `Platform` interface is exported from `clarusjs/server` for apps to type (#1613).
