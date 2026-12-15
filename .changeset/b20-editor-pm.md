---
'@clarusjs/editor': minor
---

`@clarusjs/editor/pm` re-exports ProseMirror (`prosemirror-model`, `-state`, `-view`, `-transform`, `-commands`, `-inputrules`, `-keymap`, `-history`): the same copies the editor runs on, so an extension imports `Plugin`, `Decoration`, `toggleMark` and the rest from there instead of installing `prosemirror-*` at the editor's exact versions (#1139). The playground runs it too.
