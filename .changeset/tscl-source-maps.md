---
'clarusjs': minor
---

Source maps for `.tscl` scripts (#884 P2). `compile()` returns `map`, a version 3 source map of the script's lines to the `.tscl`, and the Vite plugin passes it on: a stack trace through a component's script, in development and in the browser's DevTools, names the component's own line. It named the compiled module's line against the `.tscl` path before, which pointed at the wrong line. Lines the compiler writes, the template's among them, map to nothing.
