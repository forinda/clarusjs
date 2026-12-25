---
'clarusjs': patch
---

A submit error at a path no field has (`''`, or one no field is bound to) no longer blocks the form: a new submit drops it and calls `submit` again, since there's no field the visitor could change to clear it (#1828).
