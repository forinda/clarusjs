# clarusjs-notes

A [clarusjs](https://clarusjs.com) plugin.

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import notes from 'clarusjs-notes'

export default defineConfig({ plugins: [clarusjs(), notes()] })
```

## What it provides

Typed in your app once `.clarusjs/plugins.d.ts` (written by the build, the dev server and `clarusjs check`) is in your tsconfig's `include`:

```ts
import { app, useLocals } from 'clarusjs/server'
app.notes.list()          // the store, made once for the server
useLocals().notes.mine()  // this visitor's notes (the visitor cookie), made once per request

import { app as browserApp } from 'clarusjs/runtime'
await browserApp.notes.add('hello') // in the browser: POSTs to your /api/notes endpoint
```

## Environment

It needs `NOTES_LIMIT`, how many notes the store keeps (a number, default 50), checked at build, in dev and when the server starts. To read it typed
in your own contract, extend this one:

```ts
// src/env.ts, with clarusjs({ env: './src/env.ts' })
import { defineEnv } from 'clarusjs/env'
import notesEnv from 'clarusjs-notes/env'
export const env = defineEnv({ extends: [notesEnv] })
```

## Developing it

```sh
pnpm install                                # from the repository root: this example uses workspace:* versions
pnpm --filter clarusjs-notes test           # checkPlugin(): the plugin rules, and two builds of test/fixture
pnpm --filter clarusjs-notes typecheck      # the types apps see (test/provide.test.ts)
pnpm --filter clarusjs-notes build          # dist/
```

`checkPlugin()` takes the plugin itself, not its factory: when your plugin needs options, pass them in the test (`checkPlugin(notes({ ... }))`). The rules it checks: https://clarusjs.com/reference/plugins#testing-a-plugin
