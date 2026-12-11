---
'clarusjs': minor
---

`clarusjs/forms`: errors that no field shows now have a place. These are a whole-object rule ("give a or b"), an error on a parent path (`lines`), a server error for a path with no field, and the notice when the schema itself fails. An element marked `data-cl-message="form"` in the form receives them, joined, when they're shown (after a submit or a step check). It is announced (`role="alert"`), and focused when a submit finds no field with an error. Before, such an error blocked the submit with nothing shown, focused or announced (#857).

`clarusjs/forms` grows from 4,127 B to 4,234 B gzip; its budget goes from 4,160 B to 4,240 B. It ships only to pages that use the forms engine.
