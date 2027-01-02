---
"@clarusjs/ui-primitives": patch
---

`menu-keys` has a size budget (2.5 KB + 128 gzip, measured at 2,602 B), the index's comment names its real budget, the README lists `virtualList`'s and `virtualGrid`'s required options (`onRange`, `rows`, `cols`), and `resizeColumn()`'s options type is exported as `ResizeColumnOptions` (#2250).
