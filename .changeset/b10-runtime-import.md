---
'clarusjs': patch
---

An island script may import `state`, `derived`, `shared` or `effect` from `clarusjs/runtime` itself (#1129). The browser module imported the name a second time (`SyntaxError: Identifier 'state' has already been declared`), so the island never attached; now the compiler leaves out of its own import the names the script imports. `clarusjs check` no longer reports "Import declaration conflicts with local declaration" for them.
