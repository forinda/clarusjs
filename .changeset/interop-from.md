---
'clarusjs': minor
---

New: `clarusjs/interop`, a new entry with `from()`, which turns a store from another library (Zustand, Redux, RxJS, nanostores, XState, Preact signals, or any `subscribe()` or `(set) => stop` source) into a signal. Islands use it with `shared()`: `let n = shared(from(store, { get, set }))` reads the store's value when the island attaches (also after a fragment navigation or a late attach), follows its changes, and writes back through `set`. The server never subscribes. It is its own module (about 0.3 KB gzip), so the browser runtime doesn't grow. See the new External stores guide.
