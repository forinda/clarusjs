---
'@clarusjs/editor': minor
'@clarusjs/ui': patch
---

Pending changes (#1147): with the `pendingChanges` extension, `propose(editor, range, source)` shows a proposed replacement (text, or a stream of chunks re-rendering as it comes) as a word diff, `data-part="diff-delete"` and `"diff-insert"` decorations, the editor read-only (and focusable) meanwhile. `accept()` (Mod-Enter) replaces the range in one undo step, the value changing only then; `reject()` (Escape) restores the selection. `wordDiff()` is exported. `@clarusjs/ui` strikes deletions and underlines insertions.
