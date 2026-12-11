---
'clarusjs': minor
---

New `lens(signal, ...path)` in `clarusjs/runtime` (#1299, #839 C7): a signal for one part of a store, a shared store, a model or another lens. Reading it follows only that part; writing it sets a copy of the signal's value along the path, so everything else keeps its identity, and the same value writes nothing. Its `initial` is the part of the signal's initial value, so `shared(lens(cart, 'lines', 0, 'qty'))` gives an island one field of a store and renders on the server as `shared()` does. Typed one step at a time, up to four (lens a lens for more). `lens()` of an island's own state or model in its script is a compile error saying to change the part directly, and of its `shared()` name for a store, saying to lens the store: `shared(lens(store, 'qty'))`.
