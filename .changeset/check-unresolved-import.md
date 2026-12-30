---
'clarusjs': patch
---

`clarusjs check` reports an `@import` that nothing resolves (a stylesheet, a module or a component, through a relative or root path, a path alias or a package) as an error at its line and column, as `vite build` fails on it, instead of saying "No errors." (#2097). The build's error for a missing stylesheet names its `@import` at its line and column too.
