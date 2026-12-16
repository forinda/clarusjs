---
'@clarusjs/ui': patch
---

Under reduced motion the tabs' indicator, the switch's thumb and the editor's toggle arrow move at once (#1590 review): `ui.css`'s reduced-motion rule reaches parts and their descendants but not their `::before` or `::after`, so each of these stops its own transition.
