---
"@clarusjs/eslint-plugin": patch
---

`prefer-const` leaves a `state()` the template writes alone however it's declared: with a type (`let open: boolean = state(false)`) or with `state(` on the next line. Before, it was reported, and `--fix` made it `const` (#2070).
