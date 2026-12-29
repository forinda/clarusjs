---
"clarusjs": patch
---

`clarusjs check` type-checks a component imported by a relative path from outside `src/` (a `components/` folder at the project root, a monorepo sibling) as the build resolves it. Before, it reported a false `TS2307: Cannot find module … (in generated code)` and hid the page's real prop errors (#2022).
