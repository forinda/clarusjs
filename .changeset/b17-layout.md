---
'clarusjs': patch
---

A layout that renders the document (`<html>`) inside another layout (a config layout around a folder `+layout.tscl`, say) is now reported when the dev server or a build starts. The warning names both layouts, the first page affected and the fix. Before, that markup landed before `<html>` silently: the first paint was unstyled and view transitions were skipped (#1125).
