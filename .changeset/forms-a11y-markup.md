---
'@clarusjs/ui-primitives': patch
'clarusjs': patch
---

Accessible form markup (#858):

- `form-errors` (the error summary) is no longer `role="alert"`. The forms engine focuses the first field with an error, which reads its own message; an alert talked over that focus move, then read the whole remaining list again each time an error was fixed.
- The `form()` JSDoc example puts the message outside the `<label>` (inside it, the error became part of the field's name) and no longer disables the submit button while `f.submitting`: a disabled button loses focus, which drops to the page, and the engine already runs one submit at a time.
