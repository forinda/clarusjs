---
'clarusjs': minor
---

The dev server serves an OpenAPI 3.1 document of the app's endpoints at `/__clarusjs/openapi.json`, made on each request: every endpoint with its methods and path params, and a `defineHandler()`'s schemas as JSON Schema (through Standard JSON Schema; a schema without it is `{}` with an `x-clarusjs-note`). Plain endpoints are read from their source, not run. The plugin's `api.endpoints()` gives the same manifest, for devtools (#1595). A `.ts` file under `src/pages` that exports no method (a helper module) is no longer listed as a server route, so adapters no longer route it to the server.
