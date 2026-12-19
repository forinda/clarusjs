---
'clarusjs': minor
---

Events (#832):

- `.stop` (or `stopPropagation()`) in a handler for an event that doesn't bubble (`focus`, `blur`, `mouseenter`…) no longer silences the element's own listeners, a `[use]` behaviour's or a widget's: the island's handlers for such an event now run at its target, after those listeners, not on the way down.
- `.passive`, a new modifier: the island listens passively, so a scroll that starts on it doesn't wait for a `(wheel)`, `(touchstart)` or `(touchmove)` handler. `.passive` with `.prevent` is a compile error (a passive listener can't prevent).
