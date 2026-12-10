---
'clarusjs': patch
---

In an island, a spread's `value` and `checked` now set the field's property as `[value]` and `[checked]` do, so a field the user typed in or clicked still follows the state (#830); a field changed before the island attached keeps what the user did. A spread key whose case changes between updates (`Title`, then `title`) no longer removes the attribute it just set on an HTML element.
