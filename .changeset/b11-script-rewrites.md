---
'clarusjs': patch
---

Fixes to how an island's script is compiled for the browser:

- An assignment to state whose value is used (`a = b = v`, `x = (a += 1)`, a form reset `a = b = c = ''`) gives the value it set, as on the server: the browser set the outer state to `undefined` (#1226).
- A `let` in a `switch` case or a class `static {}` block that has a state's name is the block's own local: it was compiled as a read of the state and the island stopped at attach.
- A destructured `state()`, `derived()` or `shared()` (`let { a, b } = state({…})`) is an error saying to declare one state per name, or one state holding the object: its names were plain values, and the first write to one stopped the island.
- `count.set(…)` or `count.get()` on a state's name in a script is an error saying to write `count = …` or read `count`: it compiled to `count.get().set(…)` and the island stopped at attach. In an event handler it is a warning saying the same, in place of advice to copy a Map. A state holding a real `Map` or `Set` keeps its `get(key)` and the copy hint for `set(key, value)`.
