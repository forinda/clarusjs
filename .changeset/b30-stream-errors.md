---
'clarusjs': patch
---

An error from an endpoint's streamed response after its headers were sent is no longer silent: it reaches `handleError()` and is logged, on every adapter (#1607). A client that leaves mid-stream still isn't an error.
