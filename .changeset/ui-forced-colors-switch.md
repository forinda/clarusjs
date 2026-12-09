---
'@clarusjs/ui': patch
---

Forced colours (Windows High Contrast): a switch keeps its track (a `CanvasText` border, a `CanvasText` thumb; on, a `Highlight` track with a `HighlightText` thumb), and the sidebar's current page is underlined. Both had been drawn by fills and a box-shadow alone, which forced colours drop.
