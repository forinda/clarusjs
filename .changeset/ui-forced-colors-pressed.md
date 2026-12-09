---
'@clarusjs/ui': patch
---

Forced colours (Windows High Contrast): a pressed toggle, toggle-group item or editor tool (`aria-pressed="true"`) is a `Highlight` fill with `HighlightText`, with `forced-color-adjust: none` so the browser's Canvas backplate doesn't hide the text. Its tint, accent border and bar are all dropped in forced colours, so it had looked like the others.
