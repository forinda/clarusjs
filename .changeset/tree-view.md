---
'@clarusjs/ui-primitives': minor
'@clarusjs/ui': minor
---

New: `tree(el, { onSelect, onToggle })` in `@clarusjs/ui-primitives/tree.js`, for a `role="tree"` with WAI-ARIA's tree keys. It sets each item's `aria-level`, hides the groups of closed items, and gives the tree one Tab stop. ↓ ↑ Home End move through the items in view. → opens an item or goes to its first child, and ← closes it or goes to its parent (both mirrored right to left). A letter jumps to the next item starting with it, and Enter, Space or a click selects an item. `@clarusjs/ui` styles it: indented groups, a chevron that turns, a ringed row in focus, a tinted, bold selected row, and Highlight in forced colours (#1218).
