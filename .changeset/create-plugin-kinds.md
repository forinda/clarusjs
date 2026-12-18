---
'@clarusjs/create-plugin': minor
'clarusjs': minor
---

`pnpm create @clarusjs/plugin` has two more kinds, and kinds combine (`--kind provide,env`, or `all`). `provide` writes the server, request and browser maker modules, typed with `satisfies`, each declaring its value's type on `App` or `Locals`, which apps see through `.clarusjs/plugins.d.ts`; a test checks the values and the types. `env` writes the plugin's env contract, exported as `<name>/env` for apps to extend. clarusjs/runtime exports `BrowserMakers`, the browser counterpart of `ServerMakers` and `RequestMakers`; its `env` is typed as Vite gives it (`MODE` and `BASE_URL` strings, `DEV`, `PROD` and `SSR` booleans).
