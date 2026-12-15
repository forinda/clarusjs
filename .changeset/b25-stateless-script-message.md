---
'clarusjs': patch
---

`attach` on a stateless component whose `<script>` only declares (imports, types, `defProps()`, `defContext()`, `useId()`) no longer fails with "has no `<script>`": the error says the component is stateless because its script only declares.
