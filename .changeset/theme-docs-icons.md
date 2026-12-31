---
'@clarusjs/theme-docs': minor
---

The sidebar's group icons are drawn by `<icon>` from Lucide (#2135), so they follow the current Lucide set, instead of path data copied from an older one. The theme now depends on `@iconify-json/lucide`. It's read when the site builds, and nothing of it reaches a browser.

`src/parts/icons.ts` exports `GROUP_ICONS`, a map of each group icon's name to its `lucide:` icon, in place of `ICONS`, the old path arrays. A site that imported `ICONS` from that file gets an import error and can read `GROUP_ICONS` instead. A few icons look slightly different: `grid` is Lucide's `layout-grid`, `panel` is `panels-top-left`, and `overlay` is `app-window`.
