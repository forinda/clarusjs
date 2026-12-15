---
'@clarusjs/editor': minor
'@clarusjs/ui': patch
---

`moveBlocks({ handle, onHandle })` (#1187): `moveBlockUp` and `moveBlockDown` (Alt+Shift+↑/↓) move the top-level block with the caret, one undo step each, the caret staying in it. With `handle`, a labelled button beside the block under the pointer (or the caret's, focused) drags it through ProseMirror's drag and drop, and a click calls `onHandle(pos, view)`. `@clarusjs/ui`'s editor part places and reveals the handle.
