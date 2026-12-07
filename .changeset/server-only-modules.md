---
'clarusjs': minor
---

Two build checks keep server code and secrets out of what the browser gets. Code that runs in the browser can no longer import a server-only module (a file under `src/server/`, one named `*.server.ts`, `clarusjs/server`, `clarusjs/node`): the build and the dev server name the module and its importer. And `vite build` fails when the value of an environment variable named like a secret (`KEY`, `SECRET`, `TOKEN`, `PASSWORD`, `PRIVATE`, `CREDENTIAL`, `AUTH`, not `VITE_`) appears in any file under `dist/client`. A build that passed before can fail now if it shipped such a module or value: move it to `load()`, an endpoint or `<script server>`.
