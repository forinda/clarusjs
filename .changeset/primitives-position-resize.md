---
'@clarusjs/ui-primitives': patch
---

`position()` places the floating element again when it or its anchor changes size, as Floating UI's `autoUpdate` does: a `side: 'top'` popover whose content grows after opening stays above its anchor instead of growing down over it (#2044).
