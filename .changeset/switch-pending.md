---
'@clarusjs/ui-primitives': minor
---

`<switch>` can be saved first (#1254): `(request)` gets the value a press asks for before it changes, and `$info.cancel()` keeps the switch as it was until the app sets `[checked]`. `[pending]` while saving: `aria-busy="true"` and `data-pending`, presses ignored, focus kept (it isn't disabled). `[(checked)]` alone behaves as before.
