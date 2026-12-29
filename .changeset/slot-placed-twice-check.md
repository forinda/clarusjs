---
'clarusjs': patch
---

`clarusjs check` warns when an island gives content holding an `@if`, `@for` or `@await` to a slot its component places twice (#1962): that content is rendered at each slot, but the block updates only in the last copy.
