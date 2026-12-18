---
title: "Writing a plugin"
group: "Tooling"
order: 7
description: "A plugin that gives apps a value on the server, one per request and one in the browser, with the env variables it needs, all typed: from the generator to a published package."
---

# Writing a plugin

<p class="lead">A plugin packages what several apps need, a database, a session, an analytics client, so each app adds one line to its Vite config and gets the values typed. This page builds <code>clarusjs-notes</code>, a small notes store, from the generator to an app that uses it. Its whole source is in <a href="https://github.com/forinda/clarusjs/tree/main/examples/notes-plugin">examples/notes-plugin</a>, and the app in <a href="https://github.com/forinda/clarusjs/tree/main/examples/notes">examples/notes</a>.</p>

The plugin API is experimental: it can change in a minor version until 1.0. Every option is in the [plugins reference](/reference/plugins).

## Generate it

<pm [commands]="['create @clarusjs/plugin notes']" />

It asks what the plugin does: answer `provide,env` (or pass `--kind provide,env`). `provide` writes a module for each place a value can live, and `env` writes the plugin's env contract. The kinds combine; `--kind all` adds build hooks and an adapter too. You get `clarusjs-notes/`, with a test that already runs [`checkPlugin()`](/reference/plugins#testing-a-plugin):

| File | What |
|---|---|
| `src/index.ts` | The plugin: registers the modules below in `setup(ctx)`. |
| `src/server.ts` | Values made once for the server: `app.notes`. |
| `src/request.ts` | Values made once per request: `useLocals().notes`. |
| `src/browser.ts` | Values made once per page in the browser: `app.notes` from `clarusjs/runtime`. |
| `src/env.ts` | The variables the plugin needs, exported as `clarusjs-notes/env`. |
| `test/` | `checkPlugin()` on a fixture site, and the makers' values and types. |

## The values

A maker module's default export maps each key to a function that makes its value. Each module declares its value's type on `App` or `Locals`. Write the declaration in the maker module: that file is what the app's types import.

```ts [src/server.ts]
import type { ServerMakers } from 'clarusjs/server'
import { store } from './store.ts'

export default {
  notes: ({ env }) => store(env.NOTES_LIMIT as number),
} satisfies ServerMakers

declare module 'clarusjs/server' {
  interface App { notes: import('./store.ts').Store }
}
```

```ts [src/request.ts]
import type { RequestMakers } from 'clarusjs/server'

export default {
  notes: ({ cookies, app }) => {
    const visitor = cookies.get('visitor') ?? 'guest'
    return { visitor, mine: () => app.notes.list().filter((n) => n.by === visitor) }
  },
} satisfies RequestMakers

declare module 'clarusjs/server' {
  interface Locals { notes: { visitor: string; mine(): import('./store.ts').Note[] } }
}
```

A request maker gets the request, its cookies, the server values (`app`), the host's `platform` and `env`. The server maker gets `env` already parsed by the contract below, so `NOTES_LIMIT` is a number.

```ts [src/browser.ts]
import type { BrowserMakers } from 'clarusjs/runtime'
import type { Note } from './store.ts'

export default {
  notes: () => ({
    async add(text: string): Promise<Note> {
      const response = await fetch('/api/notes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) })
      if (!response.ok) throw new Error(`notes: ${response.status}`)
      return response.json() as Promise<Note>
    },
  }),
} satisfies BrowserMakers

declare module 'clarusjs/runtime' {
  interface App { notes: { add(text: string): Promise<Note> } }
}
```

`satisfies` checks each maker's shape and keeps its own return type. Every value is made on first read and then kept, so a page that never reads `app.notes` never makes the store. Server and request modules reach only the server entry; the browser module reaches only the browser.

The generated `index.ts` registers the three modules. It names each one by its path without an extension, so the tests load `src/*.ts` and the published package loads `dist/*.js`:

```ts [src/index.ts]
ctx.provide.server(here('server'))
ctx.provide.request(here('request'))
ctx.provide.browser(here('browser'))
ctx.env(here('env'))
```

## The variables it needs

```ts [src/env.ts]
import { defineEnv, v } from 'clarusjs/env'

export default defineEnv({
  name: 'clarusjs-notes',
  server: { NOTES_LIMIT: v.number().default(50) },
})
```

Registered with `ctx.env()`, the contract is checked with the app's at build, in dev and when the server starts. A missing or invalid variable stops the build and names the plugin. The [env reference](/reference/env) lists the validators. Any [Standard Schema](https://standardschema.dev) works too, so you don't make apps install a schema library they don't use.

## Test it

```sh
npm test
```

`test/plugin.test.ts` runs `checkPlugin()`: it runs setup twice and builds the fixture site twice, checking that both builds come out the same. `test/provide.test.ts` calls each maker and checks the types an app will see:

```ts [test/provide.test.ts]
test('apps see the values typed', () => {
  expectTypeOf<App['notes']>().toEqualTypeOf<Store>()
  expectTypeOf<Locals['notes']['mine']>().returns.toEqualTypeOf<Note[]>()
  expectTypeOf<BrowserApp['notes']['add']>().returns.resolves.toEqualTypeOf<Note>()
})
```

Those assertions are checked by `npm run typecheck`, not by `npm test`. Run both.

## Use it in an app

```ts [vite.config.ts]
import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import notes from 'clarusjs-notes'

export default defineConfig({ plugins: [clarusjs({ env: './src/env.ts', routes: { '/': 'server' } }), notes()] })
```

The app reads the values with no import from the plugin:

```ts [src/pages/index.load.ts]
import { app } from 'clarusjs/server'
import type { LoadContext } from 'clarusjs/server'
import { env } from '../env.ts'

export const load = ({ locals }: LoadContext) => ({
  notes: app.notes.list().map((n) => `${n.by}: ${n.text}`),
  visitor: locals.notes.visitor,
  mine: locals.notes.mine().length,
  limit: env.server.NOTES_LIMIT,
})
```

They're typed because the build, the dev server and `clarusjs check` write `.clarusjs/plugins.d.ts`, which imports each module a plugin provides. Add it to the app's tsconfig `include`, next to the [other `.clarusjs/` files](/guide/getting-started#typescript-or-javascript). To read the plugin's variables typed, the app's contract extends the plugin's:

```ts [src/env.ts]
import { defineEnv } from 'clarusjs/env'
import notesEnv from 'clarusjs-notes/env'

export const env = defineEnv({ extends: [notesEnv] })
```

An island reads the browser value from `clarusjs/runtime` where browser code runs, such as an event handler:

```tscl [src/components/add-note.tscl]
<script lang="ts">
  import { app } from 'clarusjs/runtime'
  let text = state('')
  async function add() {
    await app.notes.add(text)
    text = ''
  }
</script>
```

The example's [browser test](https://github.com/forinda/clarusjs/tree/main/examples/notes/e2e) checks all of this in a built app: the page shows the request value and the parsed limit, an island adds notes through the browser value, and the server store keeps `NOTES_LIMIT` of them.

## Publish it

```sh
npm run build   # dist/, with each module's .d.ts
npm publish
```

`clarusjs` and `vite` are peer dependencies, so the app's copies are used. The package's `clarusjs-plugin` keyword lets people find it. Name it `clarusjs-<name>` or scope it (`@you/notes`), so it never clashes with another plugin; [the rules](/reference/plugins#writing-a-plugin) say why.
