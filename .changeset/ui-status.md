---
'@clarusjs/ui': minor
---

Status roles (D3). New `--ui-info` / `--ui-info-fg` (blue, hue 250), and for danger, warning, success and info a
derived soft container and its text: `--ui-<role>-soft` (`color-mix(in oklab, var(--ui-<role>) 12%, var(--ui-bg))`) and
`--ui-<role>-soft-fg`. Light warning moves to amber, hue 75, matching dark (`#8d5e00`, was the red-orange `#b54708`,
13° from danger). Toasts of type info take `--ui-info` instead of the accent. `--ui-accent-soft` and `--ui-subtle` now
mix in oklab too (in oklch the dark `--ui-subtle` came out with no hue, which renders as a faint red-brown). Visibly:
light warnings are amber and info toasts blue. In the ui.clarusjs.com registry, the badge's destructive, success and
warning variants are soft (tinted container, coloured text) and a new info variant joins them; alerts keep their text
in the body colour, with the status colour on the border and icons, and gain an info variant.
