---
'clarusjs': patch
---

A page folder inside an installed package (`pages: [{ dir: 'node_modules/acme-docs/pages', prefix: '/acme' }]`) is built and served (#2087). Its files used to be read and then left out of the build without a word, as Vite's glob skips `node_modules`. Pages in a package pnpm links from elsewhere work too, and a package they import that the package itself doesn't have is found from the app (the docs theme a Markdown page imports).
