---
'@clarusjs/ui': minor
---

Derived colour tokens (D2). The card, popover and sidebar surfaces now alias `--ui-bg` / `--ui-fg` / `--ui-border`,
and the accent brings its own `--ui-ring`, a new `--ui-accent-hover` (`color-mix(in oklch, var(--ui-accent), black
10%)`) and `--ui-accent-soft` (`color-mix(in oklch, var(--ui-accent) 12%, var(--ui-bg))`), which `--ui-secondary`,
`--ui-muted-bg` and `--ui-sidebar-accent` follow. They're declared on `:where(:root, [data-theme], [data-ui-theme])`,
so setting `--ui-accent` (or `--ui-bg`) on the root, on a `[data-theme]` region or on any element marked
`data-ui-theme` recomputes all of them; set any derived token yourself to override it. New: `data-theme="dark"` or
`"light"` on any element gives that region the mode's colours. Changes what overriding one token does: overriding
`--ui-accent` alone now also moves the ring and tints. Visibly: the soft tint is a hair different (`#e3f2f2` before,
the 12% mix now), the default button darkens on hover instead of brightening, and floating surfaces (popovers, menus,
listboxes) take their text from `--ui-popover-fg` (an extra `color: var(--ui-fg)` overrode it, #828).
