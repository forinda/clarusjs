---
'@clarusjs/editor': minor
---

Toolbar buttons take arguments (#1148): `data-args` (JSON) on a `toolbar()` button, or `[args]` on `<editor-tool>`, goes to `run`, `can` and `active`, so `<editor-tool command="heading" [args]="[2]">` runs, disables and shows as pressed for its level. A button whose `data-args` isn't JSON stays disabled.
