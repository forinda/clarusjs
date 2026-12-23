---
'clarusjs': minor
---

`clarusjs/forms`: a field's own rules and a requirements list (#1107). `form(values, { rules: { password: [['One number', (v) => /\d/.test(v)], …] } })` gives a field `[message, test]` rules, checked on every change of the values; the first one it fails is the field's error, after its native constraint's. `f.checklist(path)` lists them all as `{ message, met }` (the new `Check` type), live and shown or not, for a list of requirements ticked as they're met; on the server it's the rules against the starting values. Forms without `rules` work as before.
