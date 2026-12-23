---
"clarusjs": minor
---

`defModel<T>(() => d, { get, set })`, as Vue's `defineModel({ get, set })` (#833): `set` decides what an assignment keeps, here and in the parent, and `get` what the component reads, on the server too. A component shows the same value whether a parent binds it or not, and a `set` that throws writes nothing. `clarusjs check` types both against the model.
