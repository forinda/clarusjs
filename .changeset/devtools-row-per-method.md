---
'@clarusjs/devtools': patch
---

The Routes tab lists each method an endpoint file exports as its own row (`/api/items` `endpoint · GET`, `endpoint · POST`), in the usual order, and the runner opened from one is fixed to that method (#1726). Before, a file's methods shared one row, with a Method field to switch between them.
