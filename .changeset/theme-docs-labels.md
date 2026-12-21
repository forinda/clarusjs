---
'@clarusjs/theme-docs': minor
---

New: `config.labels` translates the theme's own text (#1671): Skip to content, the menu buttons, On this page, the search (with `{query}` and `{n}` in its results), the copy button, the theme toggle, Last updated, the pager and the version menu. The keys and their English text are `LABELS` in `nav.ts`. A label a site leaves out stays English, marked `lang="en"` on a site in another language. The layout passes them to its parts; `copy.tscl`, `version-list.tscl` and the parts used on their own take a `labels` prop (`labelsOf(config)`). The lesson and quiz controls aren't translatable yet. The search and theme toggle scripts are TypeScript now.
