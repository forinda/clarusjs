---
'@clarusjs/ui': minor
---

New tokens: radius, motion, layer and focus scales. `--ui-radius-sm` (half of `--ui-radius`), `--ui-radius-md`,
`--ui-radius-lg` (1.5×) and `--ui-radius-full`; `--ui-duration-fast` (150ms) and `--ui-duration-normal` (200ms) with
`--ui-ease-standard` and `--ui-ease-enter` (Material 3's curves); `--ui-z-overlay` (50) and `--ui-z-toast` (60); and
`--ui-focus-width` / `--ui-focus-offset` (2px). Every rule reads them instead of literals. Visibly: items inside menus,
lists, tabs and toolbars are rounded 4px instead of 6px (half the default radius, so nested corners follow their
container), date segments keep 4px, sheets slide in on an ease-out-quint curve, and toasts sit above open popovers
and editor suggestions.
