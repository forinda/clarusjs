---
'clarusjs': patch
---

Ahead of 1.0, the compiler's helpers are marked experimental: `parse()` and its node types, `componentIndex()`, `COMPONENT_DIRS`, `libraryNames()`, `withLibraries()` and `checkIcons()`. 1.0 freezes `compile()`, its options and result, `ClarusError` and the lint API. `clarusjs mapper` (started by TypeScript) is no longer listed in `clarusjs --help`; it still runs.
