---
'@clarusjs/devtools': minor
'clarusjs': minor
---

The devtools panel (#1653): the drawer becomes a panel beside the page, with Page, Routes and Diagnostics tabs. Page is the component tree and details, now with why each island is one (#1654). Routes lists every page and endpoint with where each part runs, and opens a route with its params filled from `entries()`. Diagnostics runs `clarusjs check` on the dev server, and again after each save unless switched off. The panel follows the OS light or dark theme, with switches for toggles, a searchable combobox for paths, and search over the component and route lists. The panel is a clarusjs app built into the package and served at `/__clarusjs/devtools/`; `api.devtools` gains `suggest()`, `why()` and `diagnostics()` for it. Dev only: nothing reaches a build.
