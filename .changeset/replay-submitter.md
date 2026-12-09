---
'clarusjs': patch
---

A form submitted before its island attached with a script's `requestSubmit(button)` is replayed with that button as its submitter, so the button's `name` and `value` are sent. It was submitted without one.
