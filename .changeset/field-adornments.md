---
'@clarusjs/ui-primitives': minor
'@clarusjs/ui': minor
---

`<field>` takes a prefix and a suffix (#1253): fill its `prefix` or `suffix` slot (a currency sign, a unit, a Show button) and it sits right before or after the control; a click on one that is text focuses the control. `control="textarea"` makes the control a `<textarea>`, with the same ids, description and error wiring, and `[rows]`. A field with neither renders what it did. `@clarusjs/ui` lays a prefix or suffix out in a row with the control, joined into one box.
