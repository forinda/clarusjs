---
"@clarusjs/ui-primitives": patch
"@clarusjs/theme-docs": patch
---

Their TypeScript source, which an app checks with its own flags, type-checks under `exactOptionalPropertyTypes` and `noPropertyAccessFromIndexSignature` (`dataset['x']`, only set options passed on): an app with either flag got TS2375 and TS4111 errors from `toast.ts`, `nav.ts` and the behaviours (#2244).
