---
'@clarusjs/ui-primitives': patch
---

`dismiss()`: stopping a layer twice (an effect's cleanup and an explicit close) no longer removes another layer from the stack, so Escape still closes the outer one; and an Escape a control inside already handled (`preventDefault()`, as a combobox closing its list does) or one sent while an IME is composing no longer closes the layer (#2041).
