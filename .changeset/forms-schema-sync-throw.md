---
'clarusjs': patch
---

A form schema whose `validate` throws (rather than returning a rejected promise) now fails the same way: the form shows "The form couldn't be checked" and blocks submit, instead of the error escaping from `connect`, a field's `focusout`, `next()` or `submit()`.
