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
        ctx.adapter({ id: 'my-host', write(build) { build.writeFile('_host.json', JSON.stringify({ routes: build.serverRoutes.map((r) => r.path) })) } })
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

## Adapters

An adapter writes what a host needs to run the server routes. Its `id` is its package path (`@clarusjs/deploy/netlify`), so a host's own package never clashes with ours.

| Field | What |
|---|---|
| `id` | Its package path, shown in errors. |
| `ssrNoExternal` | The host runs the server with nothing installed: every dependency is bundled into the server. |
| `pages(build)` | Runs before the build's secret check and precompression: what it writes into the site is checked and compressed with it. Use it for files in `dist/client`. |
| `write(build)` | Runs last, after precompression: for output that copies the site as it ships. |

Both may be async. `build` describes the built site:

| Field | What |
|---|---|
| `root` | The project root. |
| `client` | The static site (`dist/client`). |
| `server` | `{ dir, entry }`: the server bundle and its entry, whose default export has `fetch(request)` and `isServerPath(pathname)`. |
| `serverRoutes` | The routes rendered per request (pages and endpoints), each `{ path, segments }`, as [`parseRoute()`](#parseroute) returns them. |
| `base` | The base's path with its slashes: `/`, or `/docs/` (also for an absolute base such as `https://cdn.example/docs/`). |
| `fragments` | [Fragment navigation](/guide/fragment-navigation) is on: server pages also answer at `<path>/index.frag.html`. |
| `writeFile(path, text)` | Write a file under `client`. |
| `writeFlatPages()` | Copy each page's `<path>/index.html` to `<path>.html`, for hosts that would otherwise redirect `/path` to `/path/`. |
| `readHeaders()` | The site's [`headers`](/reference/vite-plugin#headers) rules, as `{ regex, headers }`. |
| `headersCode()` | JavaScript defining `withHeaders(response, path)`, for a generated function on a host that applies `_headers` to static files only. |

## parseRoute()

```ts
parseRoute(path: string): AdapterRoute
```

A route as its file names it, segment by segment: a `param` has its `key` and `rest` (0 for `[id]`, 1 for `[...rest]`, 2 for `[[...rest]]`).

```ts
parseRoute('/docs/[...slug]')
// { path: '/docs/[...slug]', segments: [{ text: '' }, { text: 'docs' }, { text: '[...slug]', param: { key: 'slug', rest: 1 } }] }
```
