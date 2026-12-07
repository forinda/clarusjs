---
'clarusjs': patch
'@clarusjs/ui-primitives': patch
---

The published `package.json` has a top-level `types` field, so registries that look only there show the package as typed. Imports are unchanged: TypeScript resolves through `exports`, as before.
