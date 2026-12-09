---
'clarusjs': patch
---

`const emit = defEvents<{}>()` (or the old `events<{}>()`) with no members defines `emit` on the server and in the browser, as one with members does: a call to it no longer throws `ReferenceError: emit is not defined`. It sends nothing a parent listens for as a component event.
