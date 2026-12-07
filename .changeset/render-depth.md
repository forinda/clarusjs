---
'clarusjs': patch
---

A component that renders itself from nested data stops 256 components deep with an error naming it, instead of overflowing the stack; data that contains itself (a node that is its own child) gets the same error. The lists guide shows how to cap or flatten user-made trees.
