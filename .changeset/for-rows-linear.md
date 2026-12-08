---
'clarusjs': patch
---

Creating many `@for` rows at once takes time in proportion to the rows again (#908). Each new row cleared a cache, so looking up which island owns each row's elements walked back over every row before it, and every row re-scanned the list for islands. Rows now keep the cache while a list updates, and new rows are scanned for islands once per update, only when one contains an island.
