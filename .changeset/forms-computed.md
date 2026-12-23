---
'clarusjs': minor
---

New: `form(values, { computed: { total: (v) => … } })` puts values computed from the others in what the schema checks and `submit` gets, read only (`dirty` and `changed()` ignore them), and an error for such a path (or any path no field has) shows in a `[data-cl-message="total"]` element instead of the form's message (#1011).
