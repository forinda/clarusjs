---
'clarusjs': patch
---

A write in a template expression, and a handler's write to a `@for` row name, are now located compile errors (#842, #883). Both compiled before and were already broken:

- `{{ count++ }}`, `[title]="n = 2"`, or a write in an `@if` condition, a `@for` list or `track` or a component's prop runs at every render; in an island the text's effect wrote the signal it read and looped until the stack overflowed. Change state in an event handler, a function or an `effect()`. A callback the template holds (`[use]="(el) => (box = el)"`) runs later and may still write. A function the expression runs as it is read, called at once or given to `map`, `filter`, `forEach`, `reduce`, `some`, `every`, `find`, `flatMap`, `sort` or `replace`, is checked too.
- `(click)="row = 'x'"` (or `$index++`) in a `@for` row changed the row's own copy, not the list, so the list's next update undid it. `[(value)]="row"` was already an error; change the list instead.

New lint rule `non-reactive-update` (a warning): a plain top-level `let` that a function or a handler changes and the template shows never updates the page; the message gives the line to write, `let n = state(0)`.
