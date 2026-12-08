---
'clarusjs': patch
---

A `@transition` list no longer shows a row twice when its key comes back while the old row is still leaving, as when filtering as you type (#912). The leaving copy is removed at once and a fresh row enters, as `@if` branches do since #909.
