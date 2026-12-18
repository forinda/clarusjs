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

A clarusjs plugin is an ordinary Vite plugin with a `clarusjs` key. It goes in `plugins` next to `clarusjs()`, in any order, and can also use every Vite hook. Its `setup` runs once, in the order of `plugins`, before clarusjs reads its routes and components.

```ts [vite.config.ts]
import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import netlify from '@clarusjs/deploy/netlify'

export default defineConfig({ plugins: [clarusjs(), netlify()] })
```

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
| `writeFlatPages()` | Copy each page's `<path>/index.html` to `<path>.html`, for hosts that would otherwise redirect `/path` to `/path/`. |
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
