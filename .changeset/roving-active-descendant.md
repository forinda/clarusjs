---
'@clarusjs/ui-primitives': minor
---

New: `rovingFocus(el, { activeDescendant: true })` keeps focus on `el` (a listbox, or a combobox's input through `aria-controls`) while the arrows, Home and End move `aria-activedescendant` and `data-highlighted`; and `typeahead(el, { current })` searches from the item it names, such as the highlighted one (#1261).
