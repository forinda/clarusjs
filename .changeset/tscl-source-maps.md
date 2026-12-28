---
'clarusjs': minor
---

Source maps for `.tscl` files (#884). `compile()` returns `map`, a version 3 source map to the `.tscl`, and the Vite plugin passes it on: a stack trace through a component's script or its template, in development and in the browser's DevTools, names the component's own line. It named the compiled module's line against the `.tscl` path before, which pointed at the wrong line. The script's lines map to theirs; a template expression (a `{{ }}` hole, an `(event)`'s handler, a bound attribute, an `@if` or `@else if` condition, an `@for`'s list and `track` key, an `@await`'s promise) maps to where it's written, each of its lines to its own when it's written over several. The rest of what the compiler writes maps to nothing.
