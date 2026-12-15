---
'@clarusjs/editor': minor
---

`editorField(textarea, options)`, from `@clarusjs/editor` or `@clarusjs/editor/field`: `<editor-field>`'s progressive field as a behaviour, for an island of your own with extensions of your own (#1152). A server `<textarea>` becomes the editor with the text and caret, its id moving to the editor's box so the parts find it; in a form it posts the value and `<name>-format`, and a send checks validity, calls `onSend`, posts and clears. `value`, `onChange` and `ready(editor)` cover two-way binding. `<editor-field>` now runs on it, unchanged from outside.
