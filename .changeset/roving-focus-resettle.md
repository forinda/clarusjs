---
'@clarusjs/ui-primitives': patch
---

`rovingFocus()` settles again when items are added or removed (a `@for` changing): the group keeps one Tab stop, on the current item while it's still there and enabled, else the marked or first enabled one. Removing the current item used to leave a listbox unreachable by Tab, and added buttons were Tab stops of their own (#844).
