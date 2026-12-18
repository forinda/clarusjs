---
'@clarusjs/theme-docs': patch
---

A page no sidebar item links to (`sidebar: false`, or one the config doesn't list) shows the sidebar of the section named by its first path segment (`/guide/old-migration` → `guide`), as VitePress does, with no item marked current and no previous or next link. It used to get no sidebar.
