---
'clarusjs': patch
---

`clarusjs/fetch`: a `prefetch()` answered from a fresh cached value no longer stops a refresh already in flight for that key from being aborted when its last resource goes.
