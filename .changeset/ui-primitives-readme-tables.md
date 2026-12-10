---
'@clarusjs/ui-primitives': patch
---

README: the Parts table lists every part (all 48 `.tscl` files; it had 21) and the behaviours table every behaviour module
with its import path, including those outside the index (`resize-column.js`, `drag-drop.js`, `swipe.js`,
`virtual-list.js`, `virtual-grid.js`, `virtual-keyboard.js`) and the index's toast and sidebar exports. A test keeps
both tables complete (#1202).
