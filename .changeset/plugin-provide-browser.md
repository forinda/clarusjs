---
'clarusjs': minor
---

Plugins can give the browser values too (experimental): `ctx.provide.browser(module)` names a maker module whose default export maps each key to its maker, which gets the `VITE_` variables. Islands read them with `import { app } from 'clarusjs/runtime'`, each made on first read; the server render reading one is an error saying it is a browser value. A site without a browser provider ships no code for them.
