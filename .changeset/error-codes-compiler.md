---
'clarusjs': patch
---

Error codes, second part (#2076): most of the compiler's own checks and warnings have codes, `CL0028` to `CL0058`, each with its explanation (`clarusjs explain CL0035`, and clarusjs.com/errors): browser work without an island, server-only work in one, two-way bindings, slots and fills, layouts, `@extends`, `<fragment>`, `<icon>`, a list's keys and the rest. Some reuse an earlier code for the same rule (`track`, `__cl_` names, a hole in a `<style>`). Messages read as before. Those from a component's script analysis (an inner loop's `$index` on an outer list, a write to a list's copy) or its styles, and the lint rules, get codes next.
