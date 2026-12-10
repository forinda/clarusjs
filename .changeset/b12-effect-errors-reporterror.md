---
'clarusjs': patch
---

When several effects throw in one update, the first error is still thrown and the others now go to `reportError` in the browser (so `window.onerror` and error trackers see them) instead of only `console.error` (#885). Every effect still runs when one throws.
