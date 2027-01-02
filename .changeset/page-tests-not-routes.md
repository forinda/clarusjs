---
"clarusjs": patch
---

A test file in a route folder (`src/pages/index.test.ts`, as Getting started puts it, or any `*.test.*` / `*.spec.*` file) is no longer an endpoint: the server doesn't route it, the build doesn't bundle it (nor its `vitest` import), and `clarusjs check` doesn't type it as an endpoint (#2184).
