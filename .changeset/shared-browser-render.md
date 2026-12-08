---
"clarusjs": patch
---

`shared(store)` in a component rendered in the browser (a client route's page or layout, a child an island re-renders) renders the store's current value instead of a copy of its initial one. `let here = shared(currentUrl)` in a client route's layout no longer fails every route with "Could not load page." (a `URL` can't be copied with `structuredClone`). Server renders are unchanged: a copy of the initial value.
