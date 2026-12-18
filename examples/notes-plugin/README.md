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

Typed in your app as soon as the plugin is installed:

```ts
import { app, useLocals } from 'clarusjs/server'
app.notes.greeting     // made once for the server
useLocals().notes.path // made once per request

import { app as browserApp } from 'clarusjs/runtime'
browserApp.notes.mode  // in the browser: an event handler, or under if (browser)
```

## Environment

It needs `NOTES_GREETING` (default `hello`), checked at build, in dev and when the server starts. To read it typed
in your own contract, extend this one:

```ts
// src/env.ts, with clarusjs({ env: './src/env.ts' })
import { defineEnv } from 'clarusjs/env'
import notesEnv from 'clarusjs-notes/env'
export const env = defineEnv({ extends: [notesEnv] })
```

## Developing it

```sh
npm install
npm test        # checkPlugin(): the plugin rules, and two builds of test/fixture
npm run build   # dist/
```

`checkPlugin()` takes the plugin itself, not its factory: when your plugin needs options, pass them in the test (`checkPlugin(notes({ ... }))`). The rules it checks: https://clarusjs.com/reference/plugins#testing-a-plugin
