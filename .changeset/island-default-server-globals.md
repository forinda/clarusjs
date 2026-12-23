---
"clarusjs": patch
---

An island's input defaults (`defProps()`, `defModel()`, `defContext()`, `@input … = …`) and `defModel()`'s `{ get, set }` are checked for server-only globals (`process`, `Deno`, `Bun`, `require`), as its script is: they're compiled into the browser code, so `process.env.SECRET` in one would have been sent to the browser. It's now a located compile error. A component that isn't an island still may read one in a default.
