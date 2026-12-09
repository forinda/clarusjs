---
'@clarusjs/theme-docs': minor
---

New: the theme reads `@clarusjs/ui`'s `--ui-*` tokens, so one set of tokens styles a docs site and its UI parts.
`--bg`, `--fg`, `--muted`, `--rule` and `--accent` read `--ui-bg`, `--ui-fg`, `--ui-muted`, `--ui-border` and
`--ui-accent`, and `--sans` and `--mono` read `--ui-font` and `--ui-font-mono`, each with the theme's own value when
the `--ui-*` one isn't set. The old names stay as aliases: setting `--accent` still restyles the theme. Corners,
menu and search shadows, font weights and the focus ring read `--ui-radius-*`, `--ui-shadow`, `--ui-weight-*` and
`--ui-focus-width`/`-offset` the same way.

What visibly changes: `--surface` and `--code-bg` are derived (4% of `--fg` over `--bg`) and `--accent-soft` is the
accent mixed 12% into `--bg`, in light and dark. On a site that loads `@clarusjs/ui`, the theme takes its colours (a
white page in light mode, its border colour for rules). The off-scale corners move to the scale: 6 px to 4, 10 px to
8, 14 px to 12.
