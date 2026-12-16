---
'clarusjs': minor
---

New public API: `api(route, method, input)` from `clarusjs/fetch` calls an endpoint by its route (params put in and encoded, query from an object, body sent as `request()` sends it, under the site's base). With the generated `.clarusjs/endpoints.d.ts`, the route, method, params, query and body are checked against the endpoint, and a `defineHandler()`'s answer is typed as `Serialize<T>` (also exported: what a value becomes once sent as JSON) (#1594).
