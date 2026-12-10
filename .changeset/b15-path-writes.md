---
'clarusjs': minor
'@clarusjs/ai': patch
---

A change in place to a state in an island's script or event handlers now updates the page (#1299, #839 C1): `items.push(x)`, `form.addr.city = c`, `todos[i].done = !todos[i].done`, `form.n++`, `delete form.draft`, `items.splice(i, 1)`, a Map's `set()` and a Set's `add()`. The compiler writes each as a copy along its path, set on the state (or shared store, or model), so only that path gets new objects: the other items of a list keep their identity, and a `@for` updates only the changed row. Each gives back what JavaScript would (`const n = items.push(x)` is the length). On the server the same copy is made, so an initial value from a prop or a module is never changed. An effect that changes a state in place doesn't follow that state for it.

The "changes … in place, so the page won't update" warning is gone where the compiler writes the copy. It stays for an optional chain (`form.tags?.push(x)`), an input or a derived value, and a `@for` row's item in a handler (change the list: `todos[$index].done = true`). A change through another name (`const t = todos[0]; t.done = true`) still updates nothing, and throws in development.

The agent guidance (`clarusjs ai`'s AGENTS.md section and skill) says so.
