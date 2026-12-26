---
'clarusjs': minor
---

`clarusjs serve` and `serve()` give a request 30 seconds to arrive whole (`requestTimeout`; Node's default is 300), so a slow client can't hold a connection open for five minutes. `REQUEST_TIMEOUT` (milliseconds) raises it for big uploads over slow links, and `serve()` returns the `http.Server`.
