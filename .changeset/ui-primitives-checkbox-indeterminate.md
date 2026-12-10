---
'@clarusjs/ui-primitives': minor
---

New: `<checkbox>` takes `[indeterminate]`, the mixed state (#1242). It sets the input's `indeterminate` property after
hydration (no attribute in the server HTML, which has none for it), and the label gets `data-state="checked"`,
`"unchecked"` or `"indeterminate"` next to `data-checked`. A click on a mixed box checks it and clears the mixed state
until the parent sends a new value; bind it one way, or two ways with `[(indeterminate)]`.
