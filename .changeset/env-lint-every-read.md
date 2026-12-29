---
"clarusjs": patch
---

The `server-env-in-browser` lint rule covers every way of reading `process.env` in a browser script: through `globalThis` (or `window`, `self`, `global`), as `process['env']`, and the whole `process` taken (`const { env } = process`), not only `process.env` written out (#1948).
