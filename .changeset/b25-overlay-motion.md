---
'@clarusjs/ui': patch
---

Overlays open and close with CSS only (#863, #910): dialogs and their backdrop, popovers, menus, tooltips, preview cards and a combobox's or autocomplete's list fade and scale in and out (`@starting-style`, `display`/`overlay` allow-discrete, 150 ms, the same from any side), a sheet slides out as it slides in (a `translate` transition in place of the enter-only animation), and an accordion item opens and closes to its height (`::details-content`, `interpolate-size`). No JavaScript; none of it under reduced motion, which now covers `::backdrop` and `::details-content` too. Where a browser lacks `overlay` or `::details-content`, the exit or the height change is instant, as before.
