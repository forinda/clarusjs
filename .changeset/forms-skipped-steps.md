---
'clarusjs': minor
---

`clarusjs/forms`: a step the visitor doesn't take is a disabled `[data-cl-step]` (`<fieldset data-cl-step [disabled]="!business">`): it leaves `f.steps`, `next()`, `back()`, `go()`, `focus()` and the hash pass over it, it stays hidden (disabled while current, it hands over to the next step), and its fields' errors (native, and a step check's) don't block submit, as the browser leaves its controls out of validation and of the posted data. The schema checks the values without its fields, as the post sends them, so `submit` gets the schema's output for those; a schema that still needs one blocks submit with its message as the form's. What was typed in it is kept for when it applies again (#1010).
