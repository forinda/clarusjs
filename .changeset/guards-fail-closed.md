---
'clarusjs': minor
---

Folder guards fail closed. A guard over a static or client route (built once, then served as a file, so it could never run in production) is now an error in dev and at build: mark the folder `'server'`. `src/pages/x.tscl` (and `x.ts`) is covered by `src/pages/x/+guard.ts`, as its URL suggests. A guard file without a `guard` export, or a `guard()` returning anything but a `Response` or nothing, is an error (500) instead of a pass. `+guard.js`, `.mts` and `.mjs` are guards too.
