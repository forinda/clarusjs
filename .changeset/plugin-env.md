---
'clarusjs': minor
---

Env contracts (experimental): `clarusjs/env` has validators (`v.string()`, `number()`, `boolean()`, `url()`, `oneOf()`, `custom()`, each with `.optional()` and `.default()`) and `defineEnv({ extends, server, browser })`, a typed contract whose parsed values are read as `env.server.X`. A contract extends others (a plugin's), types included. Point the `env` option at one (`env: './src/env.ts'`), and plugins register theirs with `ctx.env(module)`: every contract is checked at build, in dev and when the built server starts, and errors name the variable and its contract, never its value (a `custom()` rejection reads as its fixed description, `v.custom(JSON.parse, 'not JSON')`, never the thrown message). Server and request makers get the parsed values.
