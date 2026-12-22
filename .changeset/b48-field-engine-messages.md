---
'@clarusjs/ui-primitives': patch
'@clarusjs/ui': patch
---

In a form with the forms engine, `field.tscl` needs no `[error]`: it has a message box the engine fills (with `aria-invalid` and `aria-describedby`), styled like the field's error, so the engine is the one source of a field's error.
