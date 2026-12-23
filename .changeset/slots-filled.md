---
'clarusjs': minor
---

New: `$slots` says which of a component's slots were given content (`@if ($slots.actions) { <div class="actions"><slot name="actions" /></div> }`). It is fixed for a render, so in an island an `@if` that reads only `$slots` is chosen on the server and may hold a `<slot />`; the browser wires only the branch that rendered. `clarusjs check` types it from the component's slots (#1779).
