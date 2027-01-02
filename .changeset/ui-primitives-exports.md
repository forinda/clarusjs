---
"@clarusjs/ui-primitives": minor
---

**Breaking:** `@clarusjs/ui-primitives` exports only its documented modules: the root, every part (`dialog.tscl`…) and the behaviours the docs import by path (`drag-drop.js`, `position.js`, `virtual-list.js` and the others on the ui-primitives page). A helper the parts share (`menu-keys.js`, `compose-rows.js`…) no longer resolves; it was never documented, and the parts that use it work as before (#2196).
