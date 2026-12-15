---
'clarusjs': patch
---

When an island's state differs at attach from what the server rendered (a tab picked from `location.hash`), a child component's attributes follow it too, as its text already did: `aria-selected`, `class` and the rest are set to the browser's values. None is removed, and `tabindex` and `open` stay the server's, since a behaviour may have set them first.
