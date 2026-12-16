---
'clarusjs': patch
---

A `@for` that reorders its rows now moves the fewest rows (#841): those outside the longest run of rows already in order. Several rows dragged forward move only themselves instead of every row they passed, and new rows added at the end aren't moved again after they go in. Moved rows keep focus as before.
