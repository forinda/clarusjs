---
title: "CLI"
group: "APIs"
order: 3
description: "The clarusjs command line: check, explain, migrate and serve."
---

# CLI

## clarusjs check

Type-checks every `.tscl` file under `src/`, and the TypeScript they use, with your project's TypeScript. Errors are reported at `file.tscl:line:col`.

```sh
clarusjs check [dir] [--json] [--strict] [--fix]
```

| Option | Meaning |
|---|---|
| `dir` | project folder (default: the current folder) |
| `--json` | print diagnostics as JSON: file, line, column, severity (`error` or `warning`), code, message. Files `--fix` rewrote are listed on stderr |
| `--strict` | fail on [lint](/guide/lint) warnings too |
| `--fix` | apply lint [fixes](/guide/lint#fixes) to the `.tscl` files, then check |

Exits with 1 when there are errors, or with `--strict`, any warning. See [Type checking](/guide/type-checking) for what it checks and how to run it in CI.

## clarusjs explain

Explains where each part of a built route runs: how it was rendered, its data, its islands and when they attach, and the JavaScript and CSS it ships. Reads `dist/clarusjs-manifest.json`, so run `vite build` first.

```sh
clarusjs explain [route] [--root dir] [--json]
```

| Option | Meaning |
|---|---|
| `route` | a route such as `/guide/state`; without one, every route is listed with its island count and JavaScript |
| `--root dir` | project folder (default: the current folder) |
| `--json` | print the route's manifest entry as JSON |

```sh
$ clarusjs explain /guide/state
/guide/state
  Rendered    at build time, to dist/client/guide/state/index.html
  Data        no loader
  Islands     theme-toggle (0.4 KB, on page load)
              copy (0.3 KB, on first interaction)
  JavaScript  4.3 KB on page load, 4.6 KB in all (gzip, 4 files)
  CSS         /assets/src/styles/docs-C2a9Lf0q.css, /assets/cl-styles-D3qK0wPz.css
```

A route with [folder or config layouts](/guide/layouts#folder-layouts) or [guards](/guide/auth#guarding-a-folder) gets two more rows (since 0.17.0): its layouts, outermost first, and its folders' `+guard.ts`, outer first.

```sh
  Layouts     src/layouts/site.tscl
              src/pages/admin/+layout.tscl
  Guards      src/pages/+guard.ts
              src/pages/admin/+guard.ts
```

Exits with 1 when the route doesn't exist or the site hasn't been built.

## clarusjs migrate

Moves each component's `@input`, `@model` and `@event` lines (and `@type`, `@interface` and `@import type`) into its `<script lang="ts">`, as `defProps()`, `defModel()` and `defEvents()`, and rewrites reads of an input to `props.name`. See [converting from directives](/guide/component-api-recipes#converting-from-directives). A script that calls the factories by their old names (`props()`, `model()`, `events()`, `context()`, renamed in 0.25) gets the new ones: only those calls change, and a call whose new name the script already declares for itself is left as it is and listed.

```sh
clarusjs migrate [paths...] [--write]
```

| Option | Meaning |
|---|---|
| `paths` | `.tscl` files or folders (default: `src`) |
| `--write` | change the files; without it, only lists what would change |

It also wraps a component's several root elements in a `<div>` (a root `<fragment>` becomes one), since a component has [one root element](/guide/components#one-root-element). It prints a note for each thing it leaves (an `@context`, an island's data `@import`), for each script that became TypeScript, and for each `<div>` it added (check the layout).

## clarusjs serve {since=0.17.0}

Serves a built site on Node: run `vite build` first. For any Node host or a container; see [Deploying](/guide/deploy#node).

```sh
clarusjs serve [dir] [--port 3000] [--host 0.0.0.0] [--origin url] [--allowed-hosts hosts]
```

| Option | Meaning |
|---|---|
| `dir` | project folder, the one with `dist/` (default: the current folder) |
| `--port` | port (default: `$PORT`, else 3000) |
| `--host` | interface to listen on (default: `$HOST`, else `0.0.0.0`, every interface) |
| `--origin url` | the site's public address, the origin of `request.url` (default: `$ORIGIN`, else [`site.url`](/guide/seo), else the `Host` header). See [setting the site's address](/guide/deploy#node) |
| `--allowed-hosts hosts` | without an origin, the `Host` names served besides `localhost` and IP addresses: `a.com,.b.com` (a leading `.` allows subdomains) or `*` (any) (default: `$ALLOWED_HOSTS`) |

Each request gets a file from `dist/client` (a page from `<path>/index.html`), else a server route or endpoint, else `404.html` with status 404. It applies `dist/client/_headers` (see [headers](/reference/vite-plugin#headers)) and sends files with an ETag. Hashed assets are cached for a year, and everything else is revalidated (`Cache-Control: no-cache`). The `.br` and `.gz` copies from [`compress: true`](/reference/vite-plugin#compress) are sent when the browser accepts them. On `SIGTERM` it finishes the requests in flight, then exits.
