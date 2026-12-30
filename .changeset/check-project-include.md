---
'clarusjs': patch
---

`clarusjs check` sees the declaration files the project's tsconfig includes outside `src/` (#2078): its config in `.clarusjs/` used to include only `../src` and its own generated files, so ambient types from elsewhere (`types/**/*.d.ts`, another framework's generated types) were lost and `check` reported errors `tsc` doesn't. They're read as `tsc` resolves the include, through `extends`. Other sources the project includes (tests, fixtures) stay unchecked, as before.
