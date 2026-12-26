---
title: "Plugins"
group: "APIs"
order: 8
description: "clarusjs plugins (experimental): a Vite plugin with a clarusjs key, and deployment adapters written on it."
---

# Plugins {since=0.34.0}

::: warning Experimental
The plugin API is new and can change in any minor version until it is marked stable. The adapters in `@clarusjs/deploy` are written on it.
:::

A clarusjs plugin is an ordinary Vite plugin with a `clarusjs` key. It goes in `plugins` next to `clarusjs()`, in any order, and can also use every Vite hook. Its `setup` runs once, in Vite's plugin order (see [the build pipeline](#the-build-pipeline)), before clarusjs reads its routes and components.

```ts [vite.config.ts]
import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import netlify from '@clarusjs/deploy/netlify'

export default defineConfig({ plugins: [clarusjs(), netlify()] })
```

## Writing a plugin

Start from the generator: it writes a plugin package that already keeps the rules below, with a test that checks them.

<pm [commands]="['create @clarusjs/plugin images']" />

It asks what the plugin does, any of `hooks` (build steps), `adapter` (a deployment host), `provide` (values for the app) and `env` (the variables it needs), or `all` (or pass `--kind provide,env`). An unscoped name gets the `clarusjs-` prefix (`clarusjs-images`); a scoped one (`@you/images`) is kept. The package has:

| File | What |
|---|---|
| `src/index.ts` | The plugin: a function returning `definePlugin({ name, clarusjs: { setup(ctx) { … } } })`. |
| `test/plugin.test.ts` | [`checkPlugin()`](#testing-a-plugin) on the fixture site, and a check of the plugin's own output. |
| `test/fixture/` | A one-page site the tests build. |
| `src/server.ts`, `src/request.ts`, `src/browser.ts` | With `provide`: the [maker modules](#provide), each typed with `satisfies` and declaring its value on `App` or `Locals`, which apps see through [`.clarusjs/plugins.d.ts`](#provide). `test/provide.test.ts` checks the values and the types. |
| `src/env.ts` | With `env`: its [env contract](/reference/env), exported as `<name>/env` so an app's contract can `extends` it. |
| `package.json` | `clarusjs` and `vite` as peer dependencies, the `clarusjs-plugin` keyword. |

A plugin's name starts with `clarusjs-` or is scoped, so it never clashes with clarusjs's own or another package's.

## definePlugin()

```ts
import { definePlugin } from 'clarusjs/plugin'

definePlugin<T extends ClarusPlugin>(plugin: T): T
```

Returns the plugin as it is, typed. A plain object with a `clarusjs` key works the same.

```ts [my-host.ts]
import { definePlugin } from 'clarusjs/plugin'

export default function myHost() {
  return definePlugin({
    name: 'my-host',
    clarusjs: {
      setup(ctx) {
        ctx.adapter({ id: 'my-host', hostFiles: ['_host.json'], package(build) { build.writeFile('_host.json', JSON.stringify({ routes: build.serverRoutes.map((r) => r.path) })) } })
      },
    },
  })
}
```

## The context

`setup(ctx)` gets:

| Field | What |
|---|---|
| `root` | The project root (Vite's `root`). |
| `command` | `'build'` or `'serve'`. |
| `mode` | Vite's mode (`'production'`, `'development'`…). |
| `adapter(adapter)` | Register a deployment adapter. A build takes one: a second is an error naming both. |
| `hook(step, fn)` | Run `fn(build)` in a step of the [build pipeline](#the-build-pipeline): `'pages'` or `'package'`. |
| `hook('config', fn)` | Run `fn(options)` once every plugin has set up, in dev and build: the [merged options](#options), frozen, for reading. |
| `extend(options)` | Add to clarusjs's [options](#options): lists and maps, merged under the app's. |
| `provide.server(module)`, `provide.request(module)`, `provide.browser(module)` | Give the app values it reads anywhere on the server ([`app`](#provide), [`useLocals()`](#provide)) or in the browser (`app` from `clarusjs/runtime`). |
| `devtools.panel(panel)` | Add a page the plugin serves to the [devtools](#devtools-panels) while `vite dev` runs. |
| `env(module)` | Register an [env contract](/reference/env) module: checked at build, in dev and when the server starts; server and request makers get its parsed values. Browser makers get `import.meta.env` as Vite gives it (strings, no defaults): read the contract's `env.browser` for parsed ones. |

## Options

A plugin brings what it needs with `ctx.extend()`: an image plugin its components, a content plugin its page source and lint rules. It adds to the app's options and never replaces them.

```ts [src/index.ts]
import { definePlugin } from 'clarusjs/plugin'

export default () => definePlugin({
  name: 'clarusjs-images',
  clarusjs: {
    setup(ctx) {
      ctx.extend({
        components: { libraries: ['clarusjs-images'] }, // <img-picture> on any page, no @import
        headers: { '/img/*': { 'Cache-Control': 'public, max-age=86400' } },
      })
    },
  },
})
```

A plugin can add `components` (`dirs`, `libraries`), `sources`, `lintRules`, `layouts`, `redirects`, `headers`, `csp` (`directives`), `head` (`tags`), `env` and `routes`. Switches (`compress`, `fragments`, `site`…) stay the app's: another key is an error naming the plugin.

| Option | Merged | When two disagree |
|---|---|---|
| `components.libraries`, `sources`, `lintRules` | the app's, then each plugin's | the app's wins; two plugins adding the same library, extension or rule name is an error |
| `components.dirs`, `env` | joined, without repeats | none |
| `layouts`, `head.tags` | the app's, then each plugin's (layouts: the app's outermost) | none |
| `routes`, `redirects`, `headers` | key by key (`headers`: header by header) | the app's wins; two plugins with different values is an error naming both |
| `csp.directives` | sources joined per directive | applies only when the app sets `csp`: a plugin doesn't turn CSP on |

With `headers: false` in the app, plugins' header rules are dropped. Plugins merge in [setup order](#the-build-pipeline); the app's options go on top. `hook('config', (options) => …)` reads the result.

An alias goes through Vite: a clarusjs plugin is a Vite plugin, and clarusjs resolves components and stylesheets through Vite's aliases.

```ts
import { fileURLToPath } from 'node:url'

definePlugin({
  name: 'clarusjs-images',
  config: () => ({ resolve: { alias: { '~images': fileURLToPath(new URL('./components', import.meta.url)) } } }),
  clarusjs: { setup(ctx) { /* … */ } },
})
```

## Provide

A plugin gives the app values it reads anywhere on the server (a loader, an endpoint, `handle()`, a helper module, a component's script while it renders) with a **maker module**: its default export maps each key to a function that makes the value.

```ts
// clarusjs-db/server.ts: the server app, made once for the process
import { Pool } from 'pg'
import type { ServerMakers } from 'clarusjs/server'
export default { db: ({ env }) => new Pool({ connectionString: env.DATABASE_URL }) } satisfies ServerMakers
```

```ts
// clarusjs-db/request.ts: this request's values
import type { RequestMakers } from 'clarusjs/server'
export type Session = { id: string; user: string }
export default {
  session: ({ cookies, app }) => app.db.query<Session>('select id, user from sessions where id = $1', [cookies.get('sid')]).then((r) => r.rows[0]),
} satisfies RequestMakers

// Each maker module declares its values' types: the app sees them through .clarusjs/plugins.d.ts.
declare module 'clarusjs/server' {
  interface App { db: import('pg').Pool }
  interface Locals { session: Promise<Session | undefined> }
}
```

```ts
// clarusjs-db/index.ts
import { definePlugin } from 'clarusjs/plugin'
export default () => definePlugin({ name: 'clarusjs-db', clarusjs: { setup(ctx) {
  ctx.provide.server('clarusjs-db/server')
  ctx.provide.request('clarusjs-db/request')
} } })
```

The app reads them through `clarusjs/server`:

```ts
import { app, useLocals } from 'clarusjs/server'
const { rows } = await app.db.query('select * from posts')
const session = await useLocals().session
```

| Point | Made | Read with | Maker gets |
|---|---|---|---|
| `provide.server` | once for the process, on first read | `app.<key>` | `{ env, mode }` |
| `provide.request` | once per request, on first read | `useLocals().<key>`, or `locals` in `load()`, guards and `handle()` | `{ request, cookies, app, platform, env }` |
| `provide.browser` | once per page, in the browser, on first read | `app.<key>` from `clarusjs/runtime` | `{ env }`: the `VITE_` variables |

- **Typed in the app.** The build, the dev server and `clarusjs check` write `.clarusjs/plugins.d.ts`, which imports each provided module, so the `declare module` blocks in them type `app` and `useLocals()` with no import of your own. Add it to your tsconfig's `include` next to the other `.clarusjs/` files ([Getting started](/guide/getting-started#typescript-or-javascript)).
- **Made on first read, then kept.** A value nothing reads is never made: a static page that doesn't read `app.db` builds without a database. A maker may return a promise; the reader awaits it. A maker that throws, or whose promise rejects, is made again on the next read.
- **Request values on a route built once** (`'static'`, and a `'client'` route's page) are the build's: its prerender request has no visitor. Read visitor values (a session) on `'server'` routes.
- **`handle()` can set a key** a plugin provides; its value then wins for that request.
- **One plugin per key.** Two plugins providing the same key stop the server, naming both; [`clarusjs check`](/reference/cli#clarusjs-check) reports it too. A maker that throws names its plugin and key (`clarusjs-db: app.db: …`).
- **Browser values** are typed on `clarusjs/runtime`'s `App` (`declare module 'clarusjs/runtime' { interface App { analytics: Analytics } }`) and read where browser code runs: an event handler, or under `if (browser)` (effects run in the server render too, so guard them). The server render reading one is an error saying so. Browser makers are synchronous; for async set-up, provide a promise. Two plugins providing one browser key are found in the browser, where the error stops the islands that import `app`, and by `clarusjs check` when the modules load in Node. A site without a browser provider ships no code for them.
- **Server values stay on the server.** Server and request maker modules are imported by the server entry alone, and `clarusjs/server` in browser code is a build error. `useLocals()` outside a request (module set-up, a timer) throws `clarusjs: useLocals() was called outside a request`.
- **A dev reload** makes the server values again on first read; the old ones aren't closed.
- **A streamed body** an endpoint returns is read after the endpoint finishes: read what it needs from `useLocals()` before returning.
- `module` is a package path, an absolute file, or a file `URL` (`new URL('./server.ts', import.meta.url)`). `env` is `process.env`.

## Devtools panels

A plugin can add its own page to the [devtools](/guide/devtools): a database browser, a queue's jobs, a cache's keys. It serves the page itself, from its own middleware, and registers it in `setup`:

```ts
import { definePlugin } from 'clarusjs/plugin'

export default () => definePlugin({
  name: 'clarusjs-db',
  clarusjs: {
    setup(ctx) {
      ctx.devtools.panel({ id: 'db', title: 'Database', icon: 'ph:database', url: '/__db/' })
    },
  },
  configureServer(server) {
    server.middlewares.use('/__db', (req, res) => res.end('<!doctype html><title>Database</title>…'))
  },
})
```

- **`id`:** letters, digits, `-` and `_`, unique across plugins. Two plugins using one id is an error naming both.
- **`title`:** shown on the dock entry or the button.
- **`icon`** (optional): an Iconify name (`ph:database`) or an image URL, for the Vite DevTools dock. Default: a puzzle piece.
- **`url`:** a path on the dev server, starting with `/`. Another origin, a scheme such as `javascript:`, or a tab or line break in it is an error.

With [Vite DevTools](/guide/devtools#with-vite-devtools), each panel is a dock entry of its own, in the hub's `app` category. Without it, the plugin's card on the devtools' **Plugins** tab has a button that opens the panel in a frame. Panels show only while `vite dev` runs. They're checked wherever setup runs, so a bad panel also fails `vite build` and is reported by `clarusjs check`.

## The build pipeline

`vite build` runs in a fixed order, and plugins join it at two steps. Hooks run in the order they were registered: plugins in Vite's order (those with `enforce: 'pre'`, then the rest, then `enforce: 'post'`, each group as listed in `plugins`; a plugin whose `apply` excludes the command is skipped), then the order within each `setup`. A step name other than `'pages'` or `'package'` is an error, as is calling `hook()` or `adapter()` after `setup` has finished. Both steps may be async.

1. **Render.** Pages are prerendered, and the 404 and 500 pages written.
2. **`pages` hooks.** Add or change site files in `dist/client`: generated pages, optimized images, flat copies of pages.
3. **Finalize.** The [CSP](/reference/vite-plugin#csp) is hashed from the HTML as it now is, then `_headers`, redirects, the sitemap and robots.txt are written. The secret check runs, and the files are precompressed.
4. **`package` hooks.** Host output: a function, a worker, `.vercel/output`. `readHeaders()` and `headersCode()` work from here on (in `pages` they throw: `_headers` isn't written yet).
5. **Seal.** `dist/client` must be as the build checked it. A `package` hook that changes or adds a file there fails the build, naming the plugin, unless the file is one of its adapter's `hostFiles`. Those files are secret-checked again.

What ships is what was checked: every page a plugin adds gets its inline scripts and styles into the CSP and goes through the secret check.

## Adapters

An adapter writes what a host needs to run the server routes. Its `id` is its package path (`@clarusjs/deploy/netlify`), so a host's own package never clashes with ours.

| Field | What |
|---|---|
| `id` | Its package path, shown in errors. |
| `ssrNoExternal` | The host runs the server with nothing installed: every dependency is bundled into the server. |
| `hostFiles` | Files in `dist/client` its `package` hook may write: ones the host reads and visitors don't get, such as `_worker.js/` (a folder, with its slash) or `_routes.json`. |
| `pages(build)` | Its `pages` hook. |
| `package(build)` | Its `package` hook. |

An adapter's hooks run where it registered, like any other plugin's. `build` describes the built site:

| Field | What |
|---|---|
| `root` | The project root. |
| `client` | The static site (`dist/client`). |
| `server` | `{ dir, entry }`: the server bundle and its entry, whose default export has `fetch(request)` and `isServerPath(pathname)`. |
| `serverRoutes` | The routes rendered per request (pages and endpoints), each `{ path, segments }`, as [`parseRoute()`](#parseroute) returns them. |
| `base` | The path pages live under, with its slashes: `/`, or `/docs/`. With an absolute base (`https://cdn.example/docs/`) only the assets move, and pages stay at `/`. |
| `fragments` | [Fragment navigation](/guide/fragment-navigation) is on: server pages also answer at `<path>/index.frag.html`. |
| `writeFile(path, text)` | Write a file under `client` (in `package`, only an adapter's `hostFiles`). |
| `writeFlatPages()` | Copy each page's `<path>/index.html` to `<path>.html`, for hosts that would otherwise redirect `/path` to `/path/`. Since 0.42 every build does this after the pages step's last hook, so it does nothing more: write pages in the pages step, and they are copied with the rest. Call it only to support older versions. |
| `readHeaders()` | The site's [`headers`](/reference/vite-plugin#headers) rules, as `{ regex, headers }`. In `package` only. |
| `headersCode()` | JavaScript defining `withHeaders(response, path)`, for a generated function on a host that applies `_headers` to static files only. In `package` only. |

## parseRoute()

```ts
parseRoute(path: string): AdapterRoute
```

A route as its file names it, segment by segment: a `param` has its `key` and `rest` (0 for `[id]`, 1 for `[...rest]`, 2 for `[[...rest]]`).

```ts
parseRoute('/docs/[...slug]')
// { path: '/docs/[...slug]', segments: [{ text: '' }, { text: 'docs' }, { text: '[...slug]', param: { key: 'slug', rest: 1 } }] }
```

## Testing a plugin

```ts
import { checkPlugin } from 'clarusjs/plugin/testing'

checkPlugin(plugin: unknown, options?: { site?: string; clarusjs?: ClarusOptions }): Promise<void>
```

Call it in the plugin's tests. It runs the plugin's `setup`, then two real builds of `site` (a project root with `src/pages/`; without one, a one-page site of its own) with `clarusjs(options.clarusjs)`, and throws one error listing every rule the plugin breaks, each with a link here:

| Rule | What it checks |
|---|---|
| shape | A Vite plugin with `clarusjs.setup` (as [`definePlugin()`](#defineplugin) makes). |
| name | Starts with `clarusjs-` or is scoped (`@you/name`). |
| setup | It finishes, with known [steps](#the-build-pipeline) only. |
| idempotent | Run again, `setup` registers the same hooks: it can run again when the config reloads, so it keeps no outside state. |
| adapter | Each of `hostFiles` is inside `dist/client` and uses `/`. |
| pipeline | The build passes the seal: nothing in `dist/client` changes in the `package` step but `hostFiles`. |
| deterministic | Two builds of the same site give the same files in `dist/`, client and server, byte for byte: no times or random values in the output. |

```ts [test/plugin.test.ts]
import { checkPlugin } from 'clarusjs/plugin/testing'
import { test } from 'vitest'
import images from '../src/index.ts'

test('images keeps the plugin rules', () => checkPlugin(images({ sizes: [640, 1280] }), { site: 'test/fixture' }))
```

It takes the plugin, not its factory: pass the options it needs. It is Node only (it runs Vite), for tests; nothing in it reaches a browser.

## Types

Types these entry points export for your own code to use, beside the ones above. Your editor shows each one's full shape.

| Type | From | What it is |
|---|---|---|
| `Adapter` | `clarusjs/plugin` | A deployment target: its `pages` and `package` hooks join the build pipeline (see `BuildStep`) where the adapter registers, in `plugins` order. |
| `BuildHook` | `clarusjs/plugin` | A build hook: one step of the pipeline (see `BuildStep`), may be async. |
| `BuildStep` | `clarusjs/plugin` | A step of `vite build` plugins join: `pages` (site files, before the CSP, headers, secret check and precompression), then `package` (host output; dist/client is then sealed but for `hostFiles`). |
| `DevtoolsPanel` | `clarusjs/plugin` | A plugin's devtools panel: a page the plugin serves on the dev server (its own middleware), shown in an iframe. With Vite DevTools it is a dock entry; without, it opens from the plugin's card in the clarusjs devtools' Plugins tab. |
| `PluginContext` | `clarusjs/plugin` | What a plugin's `setup` gets. |
| `PluginOptions` | `clarusjs/plugin` | What a plugin may add to clarusjs's options: lists and maps, merged under the app's. |
| `RouteSegment` | `clarusjs/plugin` | One segment of a route as its file names it: `[id]` is a param, `[...rest]` rest 1, `[[...rest]]` rest 2. |
| `SiteBuild` | `clarusjs/plugin` | What a build hook gets: the built site, its server bundle and routes, and helpers that keep it off clarusjs internals. |
| `AdapterRoute` | `clarusjs/plugin` | A route as its file names it (`/docs/[...slug]`), segment by segment, as an adapter gets it. |
| `ClarusPlugin` | `clarusjs/plugin` | A Vite plugin with a `clarusjs` key: what `definePlugin()` returns. |
