---
'@clarusjs/ui-primitives': minor
---

Combobox takes a `name`: the pick goes with a form as a hidden input, one per pick with `multiple`, as `chip-input`'s do. They're disabled until it attaches, so a form without JavaScript posts a `<select>` fallback alone (#1830).
