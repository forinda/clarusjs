---
'clarusjs': patch
---

A built server keeps layout and component loader data when a guard, loader or `src/server.ts` imports `clarusjs/server`: that import loaded a second copy of the handler, which replaced the store `loaded()` reads, so in production layouts and components rendered without their loaders' data (#1816).
