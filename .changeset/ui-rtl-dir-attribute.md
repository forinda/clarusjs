---
'@clarusjs/ui': patch
---

Right-to-left rules (a menu's submenu arrow, the tree's disclosure arrows, the sidebar's current-page bar) now apply in a built site. `:dir(rtl)` was rewritten by Vite 8's CSS minifier (Lightning CSS) into a `:lang()` list that a `dir="rtl"` attribute never matches. The rules now go by the `dir` attribute, still at zero weight.
