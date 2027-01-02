---
title: "Env contracts"
group: "APIs"
order: 9
description: "clarusjs/env: validators and typed env contracts that plugins and apps extend, checked at build, in dev and when the server starts."
---

# Env contracts {since=0.34.0}

An env contract declares the environment variables code needs, parses them into typed values, and is checked at build, in dev and again when the server starts. Plugins ship their own; the app's extends them.

```ts
// src/env.ts
import { defineEnv, v } from 'clarusjs/env'
import db from 'clarusjs-db/env'

export const env = defineEnv({
  extends: [db],
  server: { STRIPE_KEY: v.string(), MODE: v.oneOf(['test', 'live']) },
  browser: { VITE_SITE_NAME: v.string() },
})
```

Point the plugin's `env` option at that file. It's a path to the module, not an import:

```ts
// vite.config.ts
clarusjs({ env: './src/env.ts' })
```

Code then reads each variable where it lives, `process.env` on the server and `import.meta.env` in the browser, typed from the contract with no import {since=0.46.0}. The build, the dev server and `clarusjs check` write the types to `.clarusjs/env.d.ts`, which the [tsconfig in Getting started](/guide/getting-started#typescript-or-javascript) includes:

```ts
process.env.STRIPE_KEY          // string | undefined, as Node types process.env; checked before the server answers
import.meta.env.VITE_SITE_NAME  // string
```

On `import.meta.env` a required name is a `string`, and one with `.optional()` or `.default()` is `string | undefined`, since a default is never written back. On `process.env` every name is `string | undefined` and writable, as Node's own are {since=0.48.0}, so a `spawn()` call's `env` or a test that sets or deletes a variable still type-checks; the contract's `env.server` is the required view. The values stay the strings the environment holds. For parsed values (a number, a boolean, a default applied, one of a list), import the contract:

```ts
import { env } from '../env.ts'
env.server.POOL_SIZE  // number, from clarusjs-db's contract, 5 when unset
env.server.MODE       // 'test' | 'live'
```

The plugin loads the contract itself, before Vite's module graph: it imports through the app's aliases, as its other modules do: the `paths` of the project's own `tsconfig.json` (not one it `extends`) and `resolve.alias` (`import { isProd } from '@/common/env'`), extensionless as anywhere else, but no other Vite plugin runs on it {since=0.45.0}. An import that doesn't resolve fails the build naming the contract. `clarusjs check` reads the tsconfig `paths` but not `resolve.alias`.

## defineEnv()

```ts
function defineEnv(definition: { name?: string; extends?: EnvContract[]; server?: Entries; browser?: Entries }): EnvContract
```

Each entry is a [validator](#validators), any [Standard Schema](https://standardschema.dev) that validates synchronously (zod, Valibot, ArkType), or `true` for a required string.

- `server`: parsed on first read from `process.env`, then kept. Reading it in the browser is an error.
- `browser`: the build's values (`import.meta.env`), parsed, for browser code. Each name starts with `VITE_`. Server code reading one: declare it in `server` too.
- `extends`: other contracts, types included. A variable declared with two different validators is an error naming both contracts (`name`, default `'app'`); `true` agrees with any validator.

## Validators

| Validator | Parses | Type |
|---|---|---|
| `v.string()` | any non-empty string | `string` |
| `v.number()` | a finite number (`'5'`, `'0.5'`) | `number` |
| `v.boolean()` | `true`, `false`, `1`, `0` | `boolean` |
| `v.url()` | a URL | `string` |
| `v.oneOf(['a', 'b'])` | one of the list | `'a' \| 'b'` |
| `v.custom((raw) => value, description?)` | what your function returns; it throws to reject, reported as the description (`'not JSON'`) or `invalid` | the return type |

Each has `.optional()` (unset or empty: `undefined`) and `.default(value)`. An unset or empty variable is `missing` otherwise.

Errors name the variable, its contract and what it should be, never its value: a secret set in the wrong variable stays out of build logs. Another library's schema is reported as `invalid (a zod schema)`, and an error a `custom()` function throws is reported by its description, since either message may quote the value (`JSON.parse`'s does).

```
clarusjs: env: POOL_SIZE (clarusjs-db): not a number; STRIPE_KEY (app): missing
```

## Checked when

- **Build:** a missing or invalid variable fails `vite build`.
- **Dev:** it warns.
- **Server start:** the built server checks `process.env` before it answers anything; wrong, it doesn't start (hosts set secrets at run time, so the build's check isn't enough).

On Cloudflare Workers, secrets reach `process.env` with the `nodejs_compat` flag (and a compatibility date from 2025-04-01). Without it the server finds them missing and doesn't start.

## Browser code

A contract's module goes wherever it is imported: an island importing `src/env.ts` ships the names of its server variables and their validators (never their values). Give browser code its own contract with only `browser` entries:

```ts
// src/env.browser.ts
export const env = defineEnv({ browser: { VITE_SITE_NAME: v.string() } })
```

## In a plugin

A plugin registers its contract module so the app gets it checked without extending it, and its makers get the parsed values in `env`:

```ts
// clarusjs-db/env.ts
export default defineEnv({ name: 'clarusjs-db', server: { DATABASE_URL: v.url(), POOL_SIZE: v.number().default(5) } })

// clarusjs-db/index.ts
setup(ctx) { ctx.env('clarusjs-db/env') }
```

Its own code reads them typed from the contract: `import env from './env.ts'; env.server.POOL_SIZE`. Give the contract a `name`: errors then name the plugin even where the app extends it.

## Types

Types these entry points export for your own code to use, beside the ones above. Your editor shows each one's full shape.

| Type | From | What it is |
|---|---|---|
| `EnvEntry` | `clarusjs/env` | A contract's entry: a schema, or `true` for a required string. |
| `EnvSchema` | `clarusjs/env` | A Standard Schema (https://standardschema.dev): clarusjs's validators are, and zod, Valibot or ArkType ones work in a contract too, if they validate synchronously. |
| `EnvValues` | `clarusjs/env` | The parsed values of a contract's entries. |
| `Validator` | `clarusjs/env` | One of clarusjs's validators: a Standard Schema that parses a variable's string, with `.optional()` and `.default()`. |
| `EnvContract` | `clarusjs/env` | A contract made by `defineEnv()`: its parsed values (`server` on first read; `browser`) and what it declares. |
