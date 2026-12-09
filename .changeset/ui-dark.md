---
'@clarusjs/ui': patch
---

Dark mode as a remap, not an inversion. New `--ui-raised` (cards, sidebars) and `--ui-overlay` (popovers, menus,
listboxes) surface tokens: the background in light, and in dark 0.04 and 0.08 OKLCH lightness above it (`#1b2424`,
`#252d2d`), so floating surfaces stand apart from the page instead of relying on a border and shadow. `--ui-card` and
`--ui-sidebar` now alias `--ui-raised`, `--ui-popover` aliases `--ui-overlay`. The dark accent is the light one 0.2
lighter with 20% less chroma (`#69a8a9`, was the more saturated `#4cc9cb`; 6.5:1 on the background, 6.9:1 under its
text). Dark neutrals share the accent's hue (197), and the dark `--ui-input` is lighter (`#6b7f7f`) so control
boundaries keep 3:1 on the overlay surface too. Visibly in dark: popovers, menus and cards are a step lighter than the
page, and the primary button and links are a calmer teal.
