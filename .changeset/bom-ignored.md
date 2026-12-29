---
"clarusjs": patch
"@clarusjs/language-server": patch
---

A `.tscl` file saved with a UTF-8 byte order mark (as some Windows editors do) reads as without one: a directive on its first line is a directive again, so `clarusjs check`, `clarusjs migrate` and the build no longer report a false "a component has one root element", and `check --fix` no longer wraps the directive in a `<div>` (#2019).
