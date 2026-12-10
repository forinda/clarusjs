---
'clarusjs': patch
---

A `@for` in an island that moves the row holding focus keeps focus there (#844): moving an item up with the keyboard in a sortable list no longer drops focus to the page. Rows move with `moveBefore` where the browser has it (no blur, and media, iframes and animations in the row keep their state); elsewhere focus, with a field's selection, is put back after the move.
