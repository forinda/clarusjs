---
'clarusjs': patch
---

Inside `@for (row of rows)` in an island, a read of `rows[$index]` (the loop's own index, or an alias of it such as `let i = $index`) compiles to the row's item: `[(value)]="rows[$index].name"`, `{{ rows[$index].name }}`, a bound attribute or an `@if` condition now follow that row alone, so typing in one row no longer re-runs every row's bindings. The write-back stays a copy of the list. Compiler only: no change to the browser runtime.
