---
"clarusjs": minor
---

An interactive component's `@for` tracked by `$index` (or an alias of it) whose rows hold another `@for` gets a compiler warning, in dev and in `clarusjs check`: kept by position, an outer row gets another item when the list changes order, and its inner loop rebuilds every row it holds (reversing 100 groups of 100 rows added and removed 50,000 nodes). The warning names the list and suggests a key of the item's own (#845 N4).
