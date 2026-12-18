---
'clarusjs': minor
---

`form()`'s `submit` gets a second argument, `parsed`: the schema's output for the values (what `.trim()`, coercions, `.default()` and `.transform()` made of them), typed as the schema's output. The first argument stays the values as typed. Without a schema, `parsed` is the values.
