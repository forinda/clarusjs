---
'@clarusjs/editor': patch
---

The `toolbar()`, `bubble()` and `suggestion()` behaviours run on an editor made without clarusjs (#2074): their `editor` option takes the editor itself (from `createEditorCore()` or `createEditor()`) as well as the element the `editor` behaviour runs on. They follow it through `subscribe()` instead of clarusjs signals, so a page with the core and these behaviours bundles nothing reactive from clarusjs. `suggestion()`'s `pick` gets the editor given; with an element, it's an `Editor`, as before.
