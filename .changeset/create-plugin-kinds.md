---
'@clarusjs/create-plugin': minor
'clarusjs': minor
---

`pnpm create @clarusjs/plugin` has two more kinds, and kinds combine (`--kind provide,env`, or `all`). `provide` writes the server, request and browser maker modules, typed with `satisfies`, and declares their values on `App` and `Locals` in `index.ts`, so apps get them typed from the built `index.d.ts`; a test checks the values and the types. `env` writes the plugin's env contract, exported as `<name>/env` for apps to extend. clarusjs/runtime exports `BrowserMakers`, the browser counterpart of `ServerMakers` and `RequestMakers`.
