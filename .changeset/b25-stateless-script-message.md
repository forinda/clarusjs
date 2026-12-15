---
'clarusjs': patch
---

`attach` on a stateless component whose `<script>` only declares (imports, types, `defProps()`, `defContext()`, `useId()`) no longer fails with "has no `<script>`": the error says it only declares (`<card> only declares, so attach="idle" does nothing`).
