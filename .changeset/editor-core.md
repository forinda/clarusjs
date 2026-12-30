---
'@clarusjs/editor': patch
---

A framework-free editor core (#2074): `createEditorCore()` from `@clarusjs/editor/core` is the editor with no clarusjs signals. Its state is a snapshot from `get()` (the same object until the editor changes) with `subscribe()`, its changes come as events through `on()`/`off()` (`transaction`, `update`, `selectionUpdate`, `focus`, `blur`, `send`, `files`, `destroy`), and it has `setValue()` and `setEditable()`. A page that imports only the core bundles nothing reactive from clarusjs. `createEditor()` is now this core with its signals, so it gains `get()`, `subscribe()` and `on()` and otherwise behaves as before. `definePlugin()` takes the editor's type (`definePlugin<EditorCore>()`).
