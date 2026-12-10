---
'clarusjs': patch
---

`@transition` with `appear: true`: the content the server rendered now really animates in with CSS transitions. `-enter-from` goes on first, the browser applies it, and only then `-enter-active`; with both at once the transition ran toward `-from` and back, so nothing showed (#909). The docs now say that appear hides server content and brings it back as the island attaches, and point to `@starting-style` for animating what a page loads with.
