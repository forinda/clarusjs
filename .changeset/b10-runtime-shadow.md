---
'clarusjs': patch
---

A component script that binds `state`, `derived` or `shared` itself (an import from another module or under an alias, a function, a class, a variable) is a compile error at that name when the compiler needs the runtime's: the script calls it, or, for `state`, the island has inputs (#1131). It compiled to a browser module that declared the name twice (`SyntaxError: Identifier 'state' has already been declared`), so the island never attached, and its calls were compiled as signals whoever's function it was. Rename it, or import it under another name (`import { state as cartState } from './cart.ts'`). An unaliased import from `clarusjs/runtime` stays allowed, and so do a name shadowed inside a function and a top-level one the script never calls. `clarusjs check` reports the same error instead of "Import declaration conflicts with local declaration".
