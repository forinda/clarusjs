---
'clarusjs': minor
---

`perPage(store)` in `clarusjs/navigation` (experimental, #836): a store that starts again on each page the client router or fragment navigation shows (a filter, a selection, a wizard's step), as a full page load would. It resets after the old page goes and before the new page's islands attach, so neither page shows the other's value.
