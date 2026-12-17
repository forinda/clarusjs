---
'clarusjs': patch
---

`clarusjs/forms`: a field named like an `Object.prototype` member (`constructor`, `valueOf`, `toString`) validates like any other. It used to read `Object`'s own member as its error, so the form never became valid (#860).
