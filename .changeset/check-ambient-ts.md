---
'clarusjs': patch
---

`clarusjs check` sees ambient declarations in plain `.ts` files the project's tsconfig includes outside `src/` (#2086), not only `.d.ts` files: a file a generator writes with `declare global { … }` (or `declare module`, `declare namespace`), such as `.kickjs/types/*.ts`, is read as `tsc` reads it, so `check` no longer reports errors `tsc` doesn't. Other `.ts` files there stay unchecked.
