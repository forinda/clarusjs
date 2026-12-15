---
'clarusjs': patch
---

A comment in an `@input`, `@model`, `@context`, `@type` or `@interface` line is skipped: an apostrophe in `/* don't */` no longer opens a string that reads on through the file, a `{` or `<` in one opens no bracket, and a `// …` comment after a type or a default ends it at the line end, left out of the type (#1477).
