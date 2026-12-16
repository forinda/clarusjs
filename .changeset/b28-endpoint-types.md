---
'clarusjs': minor
---

`clarusjs check` writes `.clarusjs/endpoints.d.ts` next to `routes.d.ts`: every endpoint's route and the types of its handlers, for a typed `api()` from `clarusjs/fetch` (#1594). The dev server now writes both files too, at start and as `src/pages` changes, so `href()` and `api()` are typed without running check first, and sends a `clarusjs:routes` event to the browser when they change.
