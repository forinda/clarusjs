---
"clarusjs": patch
---

A name declared twice (two `@input`s, an `@input` and an `@model` or `@context`, an `@input` and a `defProps()` prop) or an `@event` declared twice is a located compile error naming the other line, instead of a module that fails to load (#1915).
