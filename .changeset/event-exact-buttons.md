---
"clarusjs": minor
---

Event modifiers: `.exact` runs a handler only when the system keys held are exactly those written (`(keydown.ctrl.enter.exact)`, `(click.exact)`); `.left`, `.middle` and `.right` pick a mouse button on mouse events (`(mousedown.middle)`, `(auxclick.middle)`); and `.ctrl`, `.shift`, `.alt` and `.meta` work on mouse events too (`(click.shift)`). Compiled into the handler's guard: no runtime bytes. Additive: on key events `.left` and `.right` are still the arrow keys.
