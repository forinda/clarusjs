---
'clarusjs': patch
---

A template handler that changes a `@for` row in place (`(click)="t.done = true; t.tags.push(1)"`) is a located warning: it compiled silently and updated nothing. The warning names the copy to write instead, `todos = todos.with($index, { ...t, done: … })` (with the loop's own index name, and in a nested loop the `let i = $index` the outer row needs).
