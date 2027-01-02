---
"clarusjs": patch
---

A Promise in a `{{ }}` hole (an async `h()` from `clarusjs/views` not awaited) is reported instead of showing as `{}`: `clarusjs check` says to await it first, and a server render throws saying so (#2225).
