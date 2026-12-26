---
'@clarusjs/content': minor
---

With `codeGroups: { tag, from }`, every code group gets your component, not only named ones: an unnamed group gets `<tag attach="visible" />` (its group has no `data-sync`). theme-docs' `code-tabs.tscl` uses it to make a group whose tabs scroll take the mouse wheel and bring a picked tab to the middle (#1849). A component that only syncs named groups should do nothing in a group without `data-sync`, as theme-docs' does.
