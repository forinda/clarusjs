---
"@clarusjs/eslint-plugin": patch
---

`prefer-const` keeps a `let` the template writes inside an `@await` block (its pending part, `@then` or `@catch`) as `let`: `--fix` no longer turns it into a `const` (#2255 review).
