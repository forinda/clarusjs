---
'@clarusjs/language-server': patch
'clarusjs': patch
---

The editor finds components as the app does in two more setups (#879). A monorepo opened at its root: each app inside it (a folder with a package.json and a src folder) is a project of its own, so its components by name, its `.clarusjs/components.json` and its clarusjs are found, with no false errors. A fresh clone, before the dev server or `clarusjs check` has written `.clarusjs/components.json`: the app's dependencies that describe their components in their package.json are used, in the language server and the TypeScript content mapper. An app also gets the clarusjs, Prettier and `@clarusjs/prettier-plugin` its monorepo hoisted (inside the trusted folder only), Find References reaches every app that imports a shared component, and an app inside an app is a project of its own. A library's components folder or `.tscl` file that links outside its package isn't read.
