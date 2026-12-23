---
'@clarusjs/editor': minor
---

`definePlugin()` and `editor.use()`: the editor's events by name (`keys` with keymap names and the input-method guard, `change` saying whether the document, the selection or the stored marks changed, `focus`, `blur`, `paste`, `drop`, `click`, `hover` for the block under the pointer, `decorations`, `mount`), each handler given the `Editor`, an explicit `priority` (`'before-editor'` or `'after-editor'`), and a raw `plugin` spec for the rest. An extension takes the same objects in `use` (#1515).
