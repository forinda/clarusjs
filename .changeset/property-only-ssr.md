---
'clarusjs': patch
---

`[indeterminate]` on a checkbox and `[srcObject]` on `<audio>`/`<video>` no longer write an attribute into the server's HTML (#1247). They are DOM properties with no attribute: the server writes nothing for them, and an island sets the property when it attaches and whenever its value changes.
