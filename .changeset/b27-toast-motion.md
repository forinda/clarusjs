---
'@clarusjs/ui-primitives': patch
'@clarusjs/ui': patch
---

Toasts move (#910). The toast region now lets a dismissed toast leave with `exit()` (`data-closed` and `data-ending-style`, inert meanwhile, focus moving to a toast that stays) before removing it, and `ui.css` fades a new toast up and fades and collapses a leaving one, so the toasts around it slide into its place instead of jumping. Under reduced motion they come and go at once. While dragged (`data-swiping`), a toast has no `transform` transition, so it follows the pointer; it snaps back with one when let go.
