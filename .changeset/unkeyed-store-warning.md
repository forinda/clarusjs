---
"clarusjs": minor
---

In development, the server warns when an island renders a store without a key that the request set. `shared()` on the server renders such a store's starting value, so the request's value was lost on the page with no message. The warning comes once a store and says to give the store a key, `state(initial, { key: '…' })`, to render and send the request's value (#836).
