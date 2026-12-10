---
'clarusjs': patch
---

Events and model writes a child island sends before its parent island has attached (a parent with `attach="idle"`, `"visible"` or `"interaction"`, or a slower module) are no longer lost: the parent's loader records them and sends them again once the parent is wired, as it does for clicks and input (#833). The child keeps a model value it wrote meanwhile.
