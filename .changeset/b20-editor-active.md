---
'@clarusjs/editor': minor
---

`editor.active(name, ...args)` (#1140): an extension's new `active` states are asked first, with the arguments (`active('heading', 2)`); otherwise a node counts when it's anywhere around the selection, not only the parent (`active('bulletList')` inside a list item), by its type name or a command-style name, and an object argument matches its attributes (`active('heading', { level: 2 })`).
