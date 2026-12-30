---
'@clarusjs/ui-primitives': patch
---

`dragDrop()`: a keyboard pick-up is cancelled when focus leaves the held item, so Space on another item picks that one up instead of dropping the first; and stopping it mid-drag leaves no `data-grabbed`, `data-over` or `data-drop-before` marks and no transform behind (#2042).
