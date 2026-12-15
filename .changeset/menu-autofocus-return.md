---
'@clarusjs/ui-primitives': patch
---

A context menu whose item has `autofocus` gives focus back to what had it before the menu opened when an item is chosen, before `(select)` runs. The menu now records that element on `beforetoggle`, before the browser moves focus into the menu.
