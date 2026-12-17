---
'clarusjs': patch
---

`clarusjs/forms`: a server error on a list row follows its row when rows above it are removed or the rows reorder (rows are matched by identity), and goes when its row is removed. It used to stay on the old index, showing on another row, or vanish (#860).
