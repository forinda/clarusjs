---
'@clarusjs/ui-primitives': patch
---

`<sortable-list>` is one Tab stop: ↑ ↓ move focus between its items (rovingFocus) until one is picked up with Space, when they move the item as before. Each item has `aria-roledescription="sortable item"` and is described by a hidden `data-part="sortable-help"` line with the keys. Every item used to be a Tab stop, with no instructions (#844).
