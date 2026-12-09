---
'clarusjs': minor
---

New lint rule `for-outer-row` (#1036): in a nested `@for`, an inner row that reads neither its item nor `$index` but uses `$first`, `$last`, `$even`, `$odd` or `$count` is a warning, since those are the inner loop's and the outer row's was most likely meant. The message shows how to name the outer row's (`let first = $first`). An inner row that reads its item (a separator between tags, a class on its own first row) isn't reported. `LintRule` gains `'for-outer-row'`.
