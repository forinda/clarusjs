---
'clarusjs': patch
---

Toggling a `@transition` branch quickly no longer stacks copies of it (#909). When a branch comes back while its old copy is still leaving, the old copy is removed at once, as Vue does: each branch has at most one leaving copy, so toggling between two branches shows at most two copies of a branch (one leaving, one entering) instead of up to 21. With `out-in` nothing changes: a branch is inserted only after the leave ends.
