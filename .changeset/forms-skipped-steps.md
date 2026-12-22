---
'clarusjs': minor
---

`clarusjs/forms`: a step the visitor doesn't take is a disabled `[data-cl-step]` (`<fieldset data-cl-step [disabled]="!business">`): it leaves `f.steps`, `next()`, `back()`, `go()` and the hash pass over it, it stays hidden, and its fields' errors (native, and the schema's on their paths) don't block submit, as the browser leaves its controls out of validation and of the posted data. What was typed in it is kept for when it applies again (#1010).
