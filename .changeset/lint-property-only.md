---
'clarusjs': patch
---

The `attribute-name` lint rule no longer flags a binding to a DOM property that has no attribute, `[indeterminate]` on an `<input>` or `[srcObject]` on `<audio>`/`<video>` (#1247): the browser sets the property. Written as a plain attribute (`indeterminate`), the name is still flagged.
