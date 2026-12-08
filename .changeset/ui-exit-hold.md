---
'@clarusjs/ui-primitives': patch
---

`exit(el)` waits for its children's animations too, no longer waits forever for an infinite one (a spinner), and resolves `false` when `enter(el)` opened the element again before the close finished (`true` once closed), so `if (await exit(el)) el.hidden = true` doesn't hide an element that is open again (#910).
