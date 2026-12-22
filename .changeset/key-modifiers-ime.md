---
'clarusjs': patch
---

A key modifier (`(keydown.enter)`, `(keydown.ctrl.s)`) no longer runs its handler for a keystroke an IME is composing (`isComposing`, or `keyCode` 229, as Safari sends the Enter that confirms a composition), so CJK input isn't submitted half-typed. A plain `(keydown)` still gets every keystroke (#832).
