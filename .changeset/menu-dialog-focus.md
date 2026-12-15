---
'@clarusjs/ui-primitives': patch
---

Menus and context menus close before `(select)` runs, not after, so a dialog opened from a menu item gives focus back to the menu's trigger (or, for a context menu, to what had focus) when it closes (#863, WCAG 2.4.3). Visible change: a `(select)` handler now runs with the menu already closed and focus already back on its trigger. A cancelled `(select)` (`$info.cancel()`) opens the menu again as it was, its open submenus too, with focus on the chosen item.
