---
'@clarusjs/ui-primitives': minor
---

New part: `file-drop.tscl` (#1244). A real `<input type="file">` behind its label, the drop zone, so without
JavaScript it still picks files and sends them with its form; Enter or Space on the input browses. The island adds
dropping, the list of files (a preview, the name, the size and a remove button each) and the checks: `accept` (the
input's syntax), `maxSize` in bytes, `maxFiles` (one without `multiple`). The rest are refused with `(reject)`, a
`{ file, reason }` each (`'type' | 'size' | 'count'`), so the messages are the app's own. The input always holds
exactly the listed files. Props `id`, `label`, `hint`, `name`, `accept`, `multiple`, `maxSize`, `maxFiles`, `disabled`; a
`zone` slot adds to the drop zone; `[(files)]` and `(change)`. The root has `data-dragging`, `data-disabled` and
`data-invalid`.
