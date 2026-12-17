---
'@clarusjs/devtools': minor
'clarusjs': minor
---

The devtools panel (#1653): the drawer becomes a panel beside the page, with Page, Routes and Diagnostics tabs. Page is the component tree and details, now with why each island is one (#1654). Routes lists every page and endpoint with where each part runs, and opens a route with its params filled from `entries()`. Diagnostics runs `clarusjs check` on the dev server, again after each save. The panel is a clarusjs app built into the package and served at `/__clarusjs/devtools/`; `api.devtools` gains `suggest()`, `why()` and `diagnostics()` for it. Dev only: nothing reaches a build.
