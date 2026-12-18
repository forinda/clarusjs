---
'clarusjs': minor
---

`<slot [name]="…">` is a compile error ("a slot's name is fixed: write name=\"…\""). It used to pass data called `name` to the default slot, which read like a dynamic slot name and silently wasn't. Data for a fill takes another name, `[item]="…"` (#862).
