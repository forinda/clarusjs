---
"@clarusjs/ai": patch
"@clarusjs/eslint-plugin": patch
"@clarusjs/prettier-plugin": patch
"@clarusjs/create-plugin": patch
---

Peer ranges are bounded and consistent: `@clarusjs/ai`, `@clarusjs/eslint-plugin` and `@clarusjs/prettier-plugin` take `clarusjs` at `^` its minor, as the other packages do (they accepted any later version, 2.x included); a plugin from `@clarusjs/create-plugin` takes `vite` at clarusjs's own peer range (`^8.0.0`, not this repo's dev floor) (#2247).
