---
'clarusjs': minor
---

`clarusjs/forms`: errors that no field shows now have a place. These are a whole-object rule ("give a or b"), an error on a parent path (`lines`), a server error for a path with no field, and the notice when the schema itself fails. An element marked `data-cl-message="form"` in the form receives them, joined, after a submit, or as soon as a `steps` check returns them. It is announced (`role="alert"`), and focused when a submit finds no field with an error. Before, such an error blocked the submit with nothing shown, focused or announced (#857).

With a form message in each step, submit focuses the one in the shown step, or opens the step of the only one. `clarusjs/forms` grows from 4,127 B to 4,268 B gzip; its budget goes from 4,160 B to 4,272 B. It ships only to pages that use the forms engine.
