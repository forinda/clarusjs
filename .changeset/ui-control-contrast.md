---
'@clarusjs/ui': patch
---

Control boundaries and composite-field focus meet 3:1 (WCAG 1.4.11). `--ui-input` is now its own, darker grey
(`#8a939c` light, 3.1:1 on the background; `#5e7173` dark, 3.4:1) instead of a copy of `--ui-border`, which stays the
light, decorative line for cards, menus and dividers. Visibly: input, select, combobox, date, time, number and chip
fields, the editor and the switch's off track have a darker outline. The combobox, chip input, date and time fields,
number field and editor now show focus with the same 2px `--ui-ring` outline (2px offset) as every other control,
instead of a 1px border colour change and a faint 3px `--ui-accent-soft` halo.
