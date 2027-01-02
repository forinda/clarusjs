---
"@clarusjs/eslint-plugin": patch
---

`prefer-const` keeps a `let` the template writes inside an `@await` block (its pending part, `@then` or `@catch`) as `let`: `--fix` no longer turns it into a `const` (#2255 review).

Text in a string (`console.log('n++')`) no longer counts as a write, nor does a write to the name an `@then`, `@catch` or `@for` binds, so `prefer-const` reports those `let`s again (#2257 review).
