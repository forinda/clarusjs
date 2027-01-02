---
'clarusjs': minor
---

`signal` on `callLoad()`, `callEndpoint()` and `callGuard()` becomes the request's `signal`. A test can then close an event stream the call opened, the same way a visitor leaving the page does on the server (#2174).
