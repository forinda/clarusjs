---
'clarusjs': patch
---

A compound nested in the same compound (tabs in tabs, a menu in a menu) keeps its own model writes and events: the outer `[(value)]` and `(select)` take them only from the island they bind, not from one in its slot content (#864).
