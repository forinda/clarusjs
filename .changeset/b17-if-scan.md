---
'clarusjs': patch
---

An `@if` branch only scans for islands to attach when its HTML has one. Filtering a list with an `@if` per row used to rescan every row for each row that came back: the audit measured over a minute to clear a filter over 10,000 rows at 4x CPU slowdown. Those scans are now gone. An `@if` branch whose island leaves still lets the loader release that island. The browser runtime grows by 61 B; its budget goes from 5 KB + 1,120 B to 5 KB + 1,184 B (#843).
