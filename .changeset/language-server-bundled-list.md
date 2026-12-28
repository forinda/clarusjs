---
"@clarusjs/language-server": patch
---

The package lists what `dist/server.js` bundles (Volar, its HTML, CSS and Emmet services, the clarusjs compiler and their dependencies) in `dist/bundled.json`: each package's name, version and license (#897). The server declares no dependencies, so `npm audit` couldn't see them.
