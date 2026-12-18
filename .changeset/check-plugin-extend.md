---
'clarusjs': patch
---

`clarusjs check` now sees what plugins add with `ctx.extend()`: their page sources, lint rules, components, routes and layouts, merged under the app's options as the build merges them.
