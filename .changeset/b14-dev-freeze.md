---
'clarusjs': minor
---

In development, a state's arrays and plain objects are frozen, nested ones too (#1299, #839 C2): a change in place, such as `items.push(x)` or `todos[0].done = true`, which updates nothing, now throws a `TypeError` where it's written. A production build leaves values as they are (0 bytes). Maps, Sets, Dates and class instances aren't frozen.
