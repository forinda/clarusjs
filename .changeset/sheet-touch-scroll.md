---
'@clarusjs/ui': patch
---

A bottom or top sheet with `swipeToClose()` scrolls by touch again: `touch-action: pan-x` on the sheet stopped a finger scrolling its content. The sheet keeps the browser's touch handling, and its `data-part="sheet-handle"` takes the drag on touch (a mouse still drags it from anywhere).
