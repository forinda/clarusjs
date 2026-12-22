---
'@clarusjs/language-server': patch
---

A folder layout's own top-level `@slot('x')` fills are checked against the layouts around it, as the build checks them: a fill naming a slot none of them has is reported in the editor (#1746).
