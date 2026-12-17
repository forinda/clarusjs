---
'@clarusjs/devtools': minor
'clarusjs': minor
---

New package `@clarusjs/devtools` (#1650): a Vite plugin, `clarusjsDevtools()`, placed after `clarusjs()`, for `vite dev` only. This first version lays the foundation the inspector and panel build on (#1647):

- `clarusjs`'s plugin exposes `api.devtools`, which lists each page and endpoint with its mode, params, layouts, guards, loaders, methods and the islands it may ship. It also matches a URL to its route, as the server does (pages first), and maps each component's scope id to its file.
- The devtools plugin answers those requests over Vite's HMR channel. It refuses anything else, and every path it returns is from the project root.
- The dev server adds the devtools client to each page only when the plugin is present. Nothing of it reaches a build.
