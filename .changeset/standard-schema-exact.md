---
"clarusjs": patch
---

zod (and any Standard Schema library) type-checks under `exactOptionalPropertyTypes` in `defineHandler()`, `form()` and `defineEnv()`: clarusjs's copies of the Standard Schema types now carry the `| undefined` the spec writes on optional members (#2189).
