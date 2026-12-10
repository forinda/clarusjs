---
'clarusjs': patch
---

A `var` declared in a nested block of a script function (`if (x) { var count = 5 }`) now shadows a state of the same name in the whole function, as JavaScript hoists it. It used to compile `count` after the block to `count.get()` on a number, which threw in the browser.
