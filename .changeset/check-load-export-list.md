---
'clarusjs': patch
---

`clarusjs check` checks what `load()` returns when the loader exports it in a list (`export { load }` or `export { get as load }`), not only as `export function load` or `export const load`.
