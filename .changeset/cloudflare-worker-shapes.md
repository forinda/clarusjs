---
"@clarusjs/deploy": patch
---

`cloudflare({ worker })` refuses, at build and when the worker starts, a module whose default export is a class (the generated worker's `{ ...own.default }` copied none of its methods, so `scheduled()` was lost) and handlers exported by name (`export async function scheduled()`, which the runtime ignores), naming the fix (#2223).
