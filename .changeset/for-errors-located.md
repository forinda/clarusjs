---
'clarusjs': patch
---

A `@for` that fails while the server renders says where it is (#842). A list that can't be iterated (an object, a number) throws `file:line:col: @for (r of list) needs a list (an array or another iterable), not an object`, not `(list ?? []) is not iterable`. An error inside a row, its `track` key included, says which `@for` and which row (`…, row 2: Cannot read properties of null`) and keeps the original error as its `cause`. `null` and `undefined` still render `@empty`. The browser's runtime is unchanged.
