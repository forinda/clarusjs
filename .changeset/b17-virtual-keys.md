---
'@clarusjs/ui-primitives': patch
---

`virtualList` and `virtualGrid` only move by key when the key is pressed on the list or grid itself, or on a row or cell. A field inside a row or cell keeps its own keys: Home and End move its caret, and the arrows and Page keys stay in it. Before, the primitive took them (#843).
