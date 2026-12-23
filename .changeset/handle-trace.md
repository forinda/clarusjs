---
'clarusjs': minor
---

`handleTrace()` in src/server.ts hears each request once it is answered: its status, time, and every step that ran (`handle`, guards, `load`, the endpoint, the render) with its file and time, plus the unexpected error if there was one (#1113). Forward it to logs or OpenTelemetry. It isn't awaited, and adds no `Server-Timing` header outside `vite dev`. Experimental.
