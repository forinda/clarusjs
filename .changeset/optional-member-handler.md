---
"clarusjs": patch
---

An optional member handler, `(click)="obj?.save"`, is called with `$event` when `obj` is set and does nothing when it isn't; before, it compiled to a statement that never called `save`. The type check treats it the same way.
