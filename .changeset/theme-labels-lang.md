---
'@clarusjs/theme-docs': patch
---

On a site whose `config.lang` isn't English, the theme's own English controls carry `lang="en"`, so screen readers read them as English: the menu, close and "More links" buttons, the theme toggle, "Skip to content" and "Edit this page on GitHub" (#1671). Search, copy, "On this page", "Last updated" and the lesson controls come later, with translatable labels.
