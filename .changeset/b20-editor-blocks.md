---
'@clarusjs/editor': minor
---

Block extensions (#1143), each opt-in: `heading({ levels })`, `bulletList` and `orderedList` (with `listItem`: Enter, Tab, Shift+Tab), `taskList` (`toggleTask`), `blockquote`, `strike`, `horizontalRule` and `image` (its `src` URL-checked like a link's `href`). `markdownShortcuts` brings their input rules (`## `, `- `, `1. `, `[ ] `, `> `, `~~x~~`, `---`) when they're in the editor, and `richTextExtensions()` lists them all for a document editor. `validate()` and `renderHTML()` take them like the rest. Adds `prosemirror-schema-list`.
