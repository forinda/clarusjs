---
'clarusjs': patch
---

A response body that fails after it started (a model failing mid-answer, an upstream that errors partway) is logged by the dev server, `vite preview`, `clarusjs serve` and `clarusjs/node`'s `sendResponse()`, with the method and path. It was dropped without a word. A client that goes away (a closed tab, Stop) still logs nothing; a body that fails with an error a closed connection also has (`ECONNRESET`, an `AbortError`) while the client is still there is logged (#875).
