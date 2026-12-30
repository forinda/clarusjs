---
'clarusjs': patch
---

`clarusjs check` keeps the project's `noImplicitAny` instead of forcing it off (#2091). Off, it changed TypeScript's inference, so a strict project got errors `tsc` doesn't give: an array filled after `const xs = []` typed `never[]`, and `(...args) => f(...args)` refused as a spread. Implicit-any errors in a component's script, which may be plain JavaScript, are still left out, and a project without a tsconfig checks as before.
