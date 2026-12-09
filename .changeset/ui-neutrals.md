---
'@clarusjs/ui': patch
---

Neutral secondary and muted fills, and light neutrals tinted toward the accent (D2). A new derived `--ui-subtle`
(`color-mix(in oklch, var(--ui-fg) 6%, var(--ui-bg))`) is what `--ui-secondary`, `--ui-muted-bg` and
`--ui-sidebar-accent` now follow, instead of the accent's soft tint, which stays for selection (highlighted options,
selected items). Visibly: the secondary button, muted panels, skeletons, toolbar and sidebar hovers are a light
neutral grey instead of teal, so the secondary button no longer reads as a weaker primary; ghost and outline buttons
hover to the same grey. The light text, muted text, border and input colours move from blue-grey (hue about 250) to the
accent's teal hue at the same lightness: `#112323`, `#576869`, `#c6d3d3` and `#869595` (contrast unchanged: 16.3, 5.85,
1.54 and 3.11:1 on white).
