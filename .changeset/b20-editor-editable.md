---
'@clarusjs/editor': minor
---

`editor.editable` is a signal (#1141): `editable.set(false)` makes the field read-only at any time (`contenteditable="false"`, `aria-readonly`), commands refuse, `toolbar()` disables its buttons and suggestion lists close; the app's own transactions still apply. `set(true)` edits again. The `editable` option still sets where it starts.
