---
"clarusjs": patch
---

Pages and server routes answer over HTTP/2 (Vite's dev and preview servers with `server.https`, a Node HTTP/2 server through `toRequest()`): its pseudo-headers are left out and the host is read from `:authority` (#2011). `toRequest()` and `sendResponse()` (`clarusjs/node`) take HTTP/2's request and response types too.
