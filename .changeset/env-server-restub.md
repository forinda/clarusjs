---
"clarusjs": patch
---

An env contract's `env.server` reads `process.env` again when a variable it names has changed, so `vi.stubEnv()` in a later test is seen (it was parsed once, on the first read). While nothing it names changes, it gives the same object (#2201).
