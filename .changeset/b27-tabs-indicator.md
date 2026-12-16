---
'@clarusjs/ui-primitives': patch
'@clarusjs/ui': patch
---

Tabs have a sliding indicator (#910). Once attached, the tabs island writes the selected tab's place on the tab list (`--ui-tab-x`, `--ui-tab-w`, and `data-indicator`), kept up to date as the tabs or the list resize, and `ui.css` draws one bar under it, the list's `::after`, that slides to the next selected tab. Before the island attaches, the selected tab's own underline shows as before; custom styles on `[aria-selected='true']` keep working. Under reduced motion it moves at once.
