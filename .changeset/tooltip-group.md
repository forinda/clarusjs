---
'@clarusjs/ui-primitives': minor
---

Tooltips in a toolbar open at once while the group is warm (#1255): triggers inside an element with `data-tooltip-group` skip their delay while one of the group's tooltips is open, and for 300 ms after it closes (the attribute's value sets that, in ms). `<tooltip-trigger>` takes `delay` (default 300). Browsers with `interestfor` show the part's tooltips themselves, so there the group changes nothing.
