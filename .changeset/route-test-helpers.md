---
'clarusjs': minor
---

`clarusjs/testing` can now test routes without a build: `callLoad()`, `callEndpoint()` and `callGuard()` (#2152). Each sends one request through the server's own handler for the module the test imports. The cookie jar, `status()`, `cache()`, the same-origin check on writes, an endpoint's schemas and `handle()`'s locals all work as they do on the server, and `vi.mock()` reaches what the module imports.

- `callLoad(page, { route, params, cookies, locals })` gives `{ data, status, response }`. `data` is what `load()` returned, or `undefined` when it answered with a `Response`.
- `callEndpoint(api, { method, body })` gives the `Response`.
- `callGuard(guard, { route, locals })` gives the guard's `Response`, or `undefined` when it lets the request through. What it puts in `locals` is copied back.
