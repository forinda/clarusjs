---
'clarusjs': patch
---

The warning for an array element changed in place (`todos[i].done = true`) suggests `todos = todos.with(i, { ...todos[i], done: … })` or `todos.map(…)`, no longer `todos = { ...todos, … }`, which spread the array into an object and broke the `@for` over it. A mutating call deeper in state (`form.tags.push(x)`) names the part to copy, not an array copy of the whole state.
