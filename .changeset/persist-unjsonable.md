---
"clarusjs": patch
---

`persist()` keeps a store working when its value is one JSON can't hold (a BigInt, a cycle): the value stays the store's, unsaved, and development warns why, instead of `persist()` or `set()` throwing (#1901).
