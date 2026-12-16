---
'clarusjs': patch
---

The `api.openapi` build option sends the endpoint list to its schema process on stdin, so a site with many endpoints no longer fails with `spawn E2BIG` (or Windows' shorter command-line limit) (#1602).
