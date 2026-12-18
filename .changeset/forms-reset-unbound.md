---
'clarusjs': patch
---

clarusjs/forms: a native reset button also puts the form's controls that the engine doesn't bind (no two-way binding) back to their HTML defaults, as the browser's own reset would. The forms budget is now 4,600 B gzip (was 4,520).
