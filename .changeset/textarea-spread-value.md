---
"clarusjs": patch
---

A spread's `value` on a `<textarea>` (`<textarea [...]="{ value: 'hello' }">`) is its content on the server and its value in the browser, as `[value]` is, instead of a `value` attribute a textarea ignores (#1910).
