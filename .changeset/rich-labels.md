---
'@clarusjs/ui-primitives': minor
---

`radio`, `checkbox-item` and `switch` take a `label` slot, and `fieldset` a `legend` slot (#1252), for a label with more than text (a chip, a price, a second line), inside the same `data-part="label"` (`"legend"`) element; the `label` and `legend` props become optional and still work as before.
