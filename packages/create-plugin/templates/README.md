# __NAME__

A [clarusjs](https://clarusjs.com) plugin.

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import __ID__ from '__NAME__'

export default defineConfig({ plugins: [clarusjs(), __ID__()] })
```
// @kind provide

## What it provides

Typed in your app once `.clarusjs/plugins.d.ts` (written by the build, the dev server and `clarusjs check`) is in your tsconfig's `include`:

```ts
import { app, useLocals } from 'clarusjs/server'
app.__ID__.greeting     // made once for the server
useLocals().__ID__.path // made once per request

import { app as browserApp } from 'clarusjs/runtime'
browserApp.__ID__.mode  // in the browser: an event handler, or under if (browser)
```
// @end
// @kind env

## Environment

It needs `__ENV___GREETING` (default `hello`), checked at build, in dev and when the server starts. To read it typed
in your own contract, extend this one:

```ts
// src/env.ts, with clarusjs({ env: './src/env.ts' })
import { defineEnv } from 'clarusjs/env'
import __ID__Env from '__NAME__/env'
export const env = defineEnv({ extends: [__ID__Env] })
```
// @end

## Developing it

```sh
npm install
npm test        # checkPlugin(): the plugin rules, and two builds of test/fixture
npm run build   # dist/
```

`checkPlugin()` takes the plugin itself, not its factory: when your plugin needs options, pass them in the test (`checkPlugin(__ID__({ ... }))`). The rules it checks: https://clarusjs.com/reference/plugins#testing-a-plugin
