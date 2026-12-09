---
"clarusjs": patch
---

`clarusjs/compiler` re-exports the runtime's boolean and enumerated attribute sets (`BOOLEAN_ATTRS`, `ENUMERATED`) as `@internal`, for the language server's binding completions. Not public API.
