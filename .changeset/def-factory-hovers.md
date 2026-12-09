---
'clarusjs': patch
---

In a component's script, hovering `defProps`, `defModel`, `defEvents` or `defContext` shows what it does, the version it arrived in, and a link to its reference. `check` declares each one only at the factory's own statement, and only when the script calls it and doesn't declare it itself, so reading one as a value elsewhere (`const f = defProps`, which nothing compiles) is still an error.
