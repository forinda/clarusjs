---
'clarusjs': patch
---

A click on an icon (an `<svg>` or a `<path>` in it) inside a lazy island's button, made before the island attaches, is no longer lost: the replay clicks the nearest element that can be clicked (the button or link), so a link still navigates and a submit button submits.
