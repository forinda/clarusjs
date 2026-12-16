---
'clarusjs': minor
---

New plugin option `api`, for the app's endpoints, with `api.openapi`: at `vite build`, writes the OpenAPI 3.1 document of the app's endpoints into `dist/client` (at `/openapi.json`, or `path`), titled from `package.json` unless `info` is given. The `defineHandler()` modules are loaded from the built server for their schemas; one that fails to load fails the build, naming its file. Off by default (#1596).
