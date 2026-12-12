---
'@clarusjs/theme-docs': minor
---

Text sizes come from `@clarusjs/ui`'s scale (#1205): the theme's `--text-xs` … `--text-2xl` read `--ui-text-*`, headings step up by `--ui-type-ratio` (h1 `--text-3xl` to `--text-4xl`, h2 `--text-2xl`, h3 `--text-xl`), prose stays at `--text-body` (1rem), and nothing is under 12px (the 10 and 11px labels are `--text-xs`). Inline code is `--text-md` (0.875em in headings) instead of 0.9em. Headings come out slightly smaller: h1 about 29–35px (was 31–39), h2 24px (was 25).
