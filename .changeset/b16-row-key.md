---
'clarusjs': patch
---

A handler's change to a `@for` row (`t.done = true`) is written to the row by its `track` key where it is now, not at its old index (#1318): a function the handler called before it may have reordered the list. Rows tracked by `$index` (or without `track`) are still written by their index.
