---
'clarusjs': minor
---

`viewTransitions()`: each transition carries the navigation's type and direction (`back` or `forward`) as view transition types, for `:active-view-transition-type()` (Chromium 125+; older versions run it without). Elements kept across pages (`data-cl-persist`) are named `match-element` while it runs, so each animates as itself. Under `prefers-reduced-motion: reduce` pages change at once, unless `viewTransitions({ reducedMotion: true })` (#903).
