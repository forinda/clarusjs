---
'@clarusjs/ui': patch
---

The highlighted option of a combobox, listbox or autocomplete (`[data-part='option'][data-highlighted]`) and the editor's selected suggestion get a focus ring, inset inside the list, besides their tint: they are where focus is (`aria-activedescendant`), and the tint alone was 1.19:1 against the popover in light, 1.07:1 in dark (#2038, WCAG 2.4.7 and 1.4.11).
