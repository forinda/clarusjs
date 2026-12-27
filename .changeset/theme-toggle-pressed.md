---
'@clarusjs/theme-docs': minor
---

The theme toggle is named "Dark theme" in both schemes, and says whether dark is on with `aria-pressed` (#916): its state was only in words in its name ("Dark theme (switch to light)"). The `darkThemeSwitch` and `lightThemeSwitch` labels are no longer said; a site's translations of them still type-check. Translate `darkTheme` for the toggle's name.
