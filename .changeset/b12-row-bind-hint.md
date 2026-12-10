---
'clarusjs': patch
---

The error for `[(value)]` on a `@for` row variable suggests the binding from the loops it is in, each by its own index: `[(value)]="todos[$index].text"`, and in a nested loop `[(value)]="groups[i].items[$index].text"` with the `let i = $index` to add to the outer `@for`. It used to say `rows[$index].…` whatever the list was called, which in a nested loop gave `rows[$index].items[$index].text`.
