---
'clarusjs': minor
---

New `eventStream()` in `clarusjs/server`: an endpoint answers server-sent events with `send({ data, event?, id?, retry? })`, keep-alive comments, headers that keep proxies and compression from holding events back, and a `signal` that aborts when the reader goes away (#1611).
