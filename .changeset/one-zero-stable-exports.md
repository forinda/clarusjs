---
"clarusjs": minor
---

Every public export is now `@stability stable`, ahead of 1.0 (#1043): typed endpoints (`defineHandler()`, `eventStream()`, `api()`, `upload()`, `events()`, `ndjson()`), the plugin API (`clarusjs/plugin`, `clarusjs/plugin/testing`) and the values plugins provide (`app`, `App`, `Platform`), env contracts (`clarusjs/env`), `clarusjs/node`'s `createMiddleware()`, `toRequest()` and `sendResponse()`, `clarusjs/testing`, `clarusjs/forms/testing`, `clarusjs/fetch/cache`, `persist()`, `setHash()`, `perPage()`, `stable()`, `Typed<T>`, and the plugin's `pages` folders and `api` option. 1.0 is the first stable release, so what works ships stable; experimental is for what comes after it. Only the compiler's component and icon helpers (`componentIndex()`, `COMPONENT_DIRS`, `libraryNames()`, `withLibraries()`, `checkIcons()`) stay experimental.
