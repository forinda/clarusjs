---
'clarusjs': patch
---

Toggling a `@transition` branch quickly no longer stacks copies of it (#909). When a branch comes back while its old copy is still leaving, the old copy is removed at once, as Vue does, so at most two are on the page (one leaving, one entering) instead of up to 21.
