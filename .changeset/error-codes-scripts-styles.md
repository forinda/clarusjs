---
'clarusjs': patch
---

Error codes, third part (#2076): the errors and warnings from a component's script and styles have codes, `CL0059` to `CL0079`, each with its explanation (`clarusjs explain CL0066`, and clarusjs.com/errors): a script or handler that doesn't parse, TypeScript in a JavaScript script or TypeScript that needs generated code, exports, top-level await in an island, how state is read and written, `provide()`, the runtime's names, an inner loop's `$index` on an outer list, the `defProps()`, `defModel()` and `defContext()` declarations and their types, a `<style>`'s attributes, CSS that doesn't parse, `@import` in a scoped block, scoped rules that match nothing, and a change the page doesn't see. Some reuse an earlier code for the same rule (one `defProps()` per component, a `@typedef` declared twice, a server global in an island, a cast in a two-way binding). Messages read as before, and `parse()`'s `warnings` give their `code`. The lint rules get codes next.
