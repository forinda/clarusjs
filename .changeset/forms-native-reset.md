---
'clarusjs': patch
---

`clarusjs/forms`: a native `<button type="reset">` (or `form.reset()` in the DOM) resets the form's state as `reset()` does: values back to the start, errors and touched fields cleared. The browser used to reset the fields alone, so they no longer showed the state (#857).
