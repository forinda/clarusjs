---
'clarusjs': patch
---

The OpenAPI document lists a `defineHandler()`'s body for `application/x-www-form-urlencoded` and `multipart/form-data` too, as the server reads them, when the body is a flat object of strings, numbers and booleans: a form has no nesting, and one value of an array arrives as a string (#1603).
