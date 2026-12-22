---
'@clarusjs/ui-primitives': patch
---

`form-errors` links each message to the error's own `id`, as the forms engine's `f.errors` gives it (the field's message box, which focuses the field it describes, else the field), so it no longer needs an `ids` map. `ids` is deprecated; given, it still wins (#1762).
