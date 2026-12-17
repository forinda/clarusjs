---
'clarusjs': patch
---

clarusjs/forms: a server error on a list field is kept when another field in the same row is edited (a two-way binding copies the row), and equal plain values in a list keep their own errors.
