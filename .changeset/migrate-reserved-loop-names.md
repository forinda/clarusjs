---
'clarusjs': minor
---

`clarusjs migrate` renames `@for` items and aliases named `__cl_…` (deprecated in an island's `@for`, an error from the next minor): `__cl_row` becomes `row`, or `row_` when the file already uses `row`. The warning now names `clarusjs migrate`.
