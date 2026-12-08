---
'clarusjs': patch
---

A signal's effects now run in the order they first subscribed, even after one of them re-runs (#885). Before, an effect that re-ran moved behind the others, so an `@if` whose condition reads two signals (`@if (user && n > 0)`) could run its branch's text before removing the branch: after `n` changed, setting `user = null` threw `Cannot read properties of null` and left the branch in the page.
