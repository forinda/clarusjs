---
'@clarusjs/theme-docs': patch
---

The sidebar's nested groups use `isGroup()` from `nav.ts` instead of an `'items' in entry` test. `isGroup()` is now generic, so it narrows readonly inputs (a template's props) in both branches; callers need no change.
