---
'@clarusjs/editor': minor
'@clarusjs/ui': patch
---

A bubble menu (#1151): `bubble(el, { editor, show })` (`@clarusjs/editor/bubble`) and the `<editor-bubble field>` part float an element above the selection, placed by ui-primitives' `position()` (flipping below), while `show(state)` holds (by default a non-empty selection) and the editor or the bubble has focus. Escape hides it until the selection changes, it hides while the pointer drags, and a press inside keeps the selection unless it's on a field. `@clarusjs/ui` styles it as a panel.
