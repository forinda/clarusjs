---
'clarusjs': minor
---

Each route folder gets a generated `./$types` with its routes' params (#1725), written by `clarusjs check` and the dev server to `.clarusjs/types/`: `import type { Context } from './$types'` types a `defineHandler()` handler's context (`defineHandler(({ params }: Context) => …)`), and `Params` the params alone. With one route in the folder they're its; with several, name it by its file (`Params<'[item]'>`). Add `"rootDirs": [".", ".clarusjs/types"]` to `tsconfig.json` so the editor finds them. `defineHandler(handler)` takes the params type from the handler's annotation, `EndpointContext` takes it as a second parameter, and `RouteParams` is exported from `clarusjs/server`.
