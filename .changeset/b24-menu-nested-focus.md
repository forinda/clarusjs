---
'@clarusjs/ui-primitives': patch
---

A menu or context menu inside another open popover now gives focus back to its trigger (or to what had focus when it opened) before `(select)` runs, as a top-level one does: the browser gives focus back only for a popover opened with no other open.
