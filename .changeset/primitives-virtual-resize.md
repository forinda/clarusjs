---
'@clarusjs/ui-primitives': patch
---

`virtualList()` and `virtualGrid()` follow their viewport's size: a viewport that grows (a window resized, a panel opened) renders the rows now in view (#2043). `virtualGrid()` keeps its current cell inside the rows there are, so Tab into a grid whose rows were filtered reaches a cell; `virtualList()` stops observing the rows it recycled.
