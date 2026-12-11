---
'@clarusjs/ui-primitives': patch
---

`dragDrop()` leaves the keys of controls inside an item alone: Enter in a field, or Enter or Space on a button, inside a draggable item (a rank box, a delete button) did the control's job no longer, but picked the item up. Only the item itself picks up now, and a pointer pressed in a text field selects text instead of dragging the item.
