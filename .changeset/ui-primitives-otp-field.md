---
'@clarusjs/ui-primitives': minor
---

New part: `otp-field.tscl` (#1217), a one-time code shown as a box per digit. It's one native input
(`autocomplete="one-time-code"`, `inputmode="numeric"`, `pattern="[0-9]{length}"`) under the boxes, so SMS autofill,
password managers, paste and screen readers work as in any field. Typing advances, a digit typed on a filled box
replaces it, Backspace goes back, ← → Home End move (the box at the caret has `data-active`), a paste fills every box
and drops what isn't a digit. Props `id`, `label`, `name`, `length` (6), `disabled`; `[(value)]`; `(complete)` once
every box is filled.
