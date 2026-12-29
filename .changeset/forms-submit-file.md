---
"clarusjs": minor
---

Forms: a `submit` callback that throws or rejects is reported and shows `messages.submit` (or "The form couldn't be sent. Try again.") as a form-level error; it was an unhandled rejection with nothing shown. `[(value)]` on `<input type="file">`, which wrote the browser's fake path to state, is a compile error at the binding that says to read the files in `(change)` (#1932).
