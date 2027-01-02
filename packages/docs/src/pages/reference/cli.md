---
title: "CLI"
group: "APIs"
order: 3
description: "The clarusjs command line: check, explain, migrate, serve, and the mapper TypeScript starts."
---

# CLI

## clarusjs check

Type-checks every `.tscl` file under `src/`, and the TypeScript they use, with your project's TypeScript and its tsconfig's settings, so your `.ts` files get the errors `tsc` gives them {since=0.44.3}. In a component's script, which may be plain JavaScript, an untyped parameter isn't an error. Errors are reported at `file.tscl:line:col`.

```sh
clarusjs check [dir] [--json] [--strict] [--fix]
```

An `@import` that nothing resolves (a stylesheet, a module or a component, through a path or a path alias, or a package that isn't installed) is an error at its line {since=0.44.4}, as it is in `vite build`. What check can't tell, it leaves to the build: a subpath of an installed package (`some-package/missing.css`), a `#name` from package.json's `imports`, a Vite regex alias, and a virtual module (`virtual:…`).

An error with an [error code](/errors) {since=0.44.2} is followed by its source line, a caret under the place, and where its code is explained. The first line of each diagnostic reads as before:

```
src/pages/index.tscl:2:4 error clarus: unclosed {{
   2 | <p>{{ title </p>
     |    ^
     = see clarusjs explain CL0019, or https://clarusjs.com/errors/CL0019
```

| Option | Meaning |
|---|---|
| `dir` | project folder (default: the current folder) |
| `--json` | print diagnostics as JSON: file, line, column, severity (`error` or `warning`), code, message, and for an error with an [error code](/errors) {since=0.44.2} its `id` (`CL0019`) and `url`, and when it has them {since=0.44.4} its `related` places (`{ file, line, column, label }`) and its `fix`. Files `--fix` rewrote are listed on stderr |
| `--strict` | fail on [lint](/guide/lint) warnings too |
| `--fix` | apply lint [fixes](/guide/lint#fixes) to the `.tscl` files, and a template error's certain fix {since=0.44.4} (a repeated import), then check |

It also runs your [plugins'](/reference/plugins) setup and reports, as errors on `vite.config.ts`, what a build or server start would fail on:

- a key two plugins provide (for `app`, `useLocals()` or the browser `app`);
- an env variable declared with different validators by two plugins, or by a plugin and your own [contract](/reference/env);
- two plugins setting one page source, route or other [option](/reference/plugins#options) to different values, where your own config doesn't set it.

To find the keys, it imports each provided module. Makers are lazy, so no value is made, but the module's top-level code runs, as it does when the server starts. A module that can't load in Node (browser code that uses `window` at its top level) is skipped: a key it shares with another plugin is then found only when the app starts in the browser, which throws naming both plugins.

Exits with 1 when there are errors, or with `--strict`, any warning, and when the folder has no `.tscl` files or pages to check {since=0.32.0}, so a wrong path in CI fails (the message goes to stderr; with `--json`, stdout is `[]`). See [Type checking](/guide/type-checking) for what it checks and how to run it in CI.

## clarusjs explain

Given an [error code](/errors) {since=0.44.2}, `clarusjs explain CL0019` prints what the error means, why the rule exists, and a wrong and a right example, offline: the explanations ship in the package. With `--json`, the code, its title, area, the version it came in, its URL and the text.

Given a route, it explains where each part of the built route runs: how it was rendered, its data, its islands and when they attach, and the JavaScript and CSS it ships. Reads `dist/clarusjs-manifest.json`, so run `vite build` first. 1.0 freezes its options and the shape of its `--json` output.

```sh
clarusjs explain [route] [--root dir] [--json] [--flow kind]
```

| Option | Meaning |
|---|---|
| `route` | a route such as `/guide/state`; without one, every route is listed with its island count and JavaScript |
| `--root dir` | project folder (default: the current folder) |
| `--json` | print the route's manifest entry (with `--flow`, the trace) as JSON |
| `--flow kind` | trace one navigation to the route, step by step: `full`, `fragment`, `back`, `client` or `endpoint` (since 0.28.0, below) |

```sh
$ clarusjs explain /guide/state
/guide/state
  Rendered    at build time, to dist/client/guide/state/index.html
  Data        no loader
  Islands     theme-toggle (0.8 KB, on page load): island because of code in its <script> at ../theme-docs/src/theme-toggle.tscl:6:3
              copy ×4 (0.5 KB, on first interaction): island because of code in its <script> at ../theme-docs/src/copy.tscl:6:3
  JavaScript  4.3 KB on page load, 4.6 KB in all (gzip, 4 files)
  CSS         /assets/src/styles/docs-C2a9Lf0q.css, /assets/cl-styles-D3qK0wPz.css
```

Each island says why it is one (since 0.31.0): the first thing in it that needs the browser, and where. A `<script>` that runs code, an event it sends, an event or two-way binding, `[use]`, `[engine]`, `@transition` or a model. Paths are from the project folder, so a component from a linked package starts with `../`.

A route with [folder or config layouts](/guide/layouts#folder-layouts) or [guards](/guide/auth#guarding-a-folder) gets two more rows (since 0.17.0): its layouts, outermost first, and its folders' `+guard.ts`, outer first.

```sh
  Layouts     src/layouts/site.tscl
              src/pages/admin/+layout.tscl
  Guards      src/pages/+guard.ts
              src/pages/admin/+guard.ts
```

Exits with 1 when the route doesn't exist or the site hasn't been built.

### Tracing a navigation

`--flow` follows one navigation to the route as the built site runs it: which layouts wrap the page, which guards run and in what order, what answers, and what runs where. Each step names where it runs (`browser`, `host` for the files a static host serves, or `server`), what it is, its file, and its outcome: `continued` (the navigation went on), `answered`, or `skipped` (it doesn't run on this navigation), with the reason when the trace knows it: `skipped (not a client route: full page load)`. It reads the manifest and the project's `src/pages`, `src/server.ts` and `dist/client`, and runs nothing.

| Kind | The navigation |
|---|---|
| `full` | a page load: a typed address, a reload, or a link without a navigator |
| `fragment` | a link followed by [fragment navigation](/guide/fragment-navigation); a page with no fragment (a client route, an endpoint) loads normally |
| `back` | Back or Forward, taken over by the navigator of the page it goes to: the router for a client route, fragments otherwise |
| `client` | a link followed by the [client router](/guide/client-routes), from a client route's page; any other page loads normally |
| `endpoint` | a request as `fetch()` makes it: an [endpoint](/reference/server#endpoints)'s answer, or the page's HTML |

```sh
$ clarusjs explain /admin/users --flow fragment
/admin/users, fragment navigation
  browser  hook         beforeNavigate()                    continued
  server   handle       src/server.ts                       continued
  server   guard        src/pages/+guard.ts                 continued
  server   guard        src/pages/admin/+guard.ts           continued
  server   load         src/pages/admin/users.load.ts       continued
  server   render       src/layouts/site.tscl               continued
  server   render       src/pages/admin/users.tscl          continued
  browser  hook         beforeSwap()                        continued
  browser  swap         src/pages/admin/users.tscl          answered
  browser  hook         afterSwap()                         continued
```

The trace is the happy path: a guard, `handle()` or `load()` that answers (a redirect, an error) ends the navigation there instead. With `--json` it is `{ route, flow, steps: [{ where, kind, file, outcome, note? }] }`, for tools; the [MCP server](/guide/ai-coding#the-mcp-server)'s `explain` tool takes `flow` and `json` too.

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

In the folder it runs in, it also rewrites `vite.config` {since=0.36.0}: the removed `adapter: 'netlify'` (or `'vercel'`, `'cloudflare'`) option of `clarusjs()` becomes the plugin from `@clarusjs/deploy`, imported and added after `clarusjs()` in `plugins`. A config it can't rewrite safely (the option computed, `clarusjs()` not in a `plugins: [...]` list) is left as it is, with a note. An `adapter` that only comes from a spread (`clarusjs({ ...shared })`) isn't seen: the file stays as it is with no note, and the build's error names the plugin to add by hand.

It notes what 0.38 changed without an error {since=0.48.0}: each `(group)` folder under `src/pages`, whose pages moved (`/(marketing)/pricing` is `/pricing`), and with `head.titleTemplate` in the config, each page whose `<cl-head>` `<title>` it now wraps (`<title template="false">` keeps one as written).

## clarusjs serve {since=0.17.0}

Serves a built site on Node: run `vite build` first. For any Node host or a container; see [Deploying](/guide/deploy#node).

```sh
clarusjs serve [dir] [--port 3000] [--host 0.0.0.0] [--origin url] [--allowed-hosts hosts]
```

| Option | Meaning |
|---|---|
| `dir` | project folder, the one with `dist/`, or, for a build with its own [`build.outDir`](/reference/vite-plugin#what-it-does), that folder (default: the current folder) |
| `--port` | port (default: `$PORT`, else 3000) |
| `--host` | interface to listen on (default: `$HOST`, else `0.0.0.0`, every interface) |
| `--origin url` | the site's public address, the origin of `request.url` (default: `$ORIGIN`, else [`site.url`](/guide/seo), else the `Host` header). See [setting the site's address](/guide/deploy#node) |
| `--allowed-hosts hosts` | without an origin, the `Host` names served besides `localhost` and IP addresses: `a.com,.b.com` (a leading `.` allows subdomains) or `*` (any) (default: `$ALLOWED_HOSTS`) |
| `--no-compress` | don't compress responses as they're sent, for a proxy in front that does; the `.br` and `.gz` copies from `compress: true` are still sent {since=0.46.0} |

Each request gets a file from `dist/client` (a page from `<path>/index.html`), else a server route or endpoint, else `404.html` with status 404. It applies `dist/client/_headers` (see [headers](/reference/vite-plugin#headers)) and sends files with an ETag. Hashed assets are cached for a year, and everything else is revalidated (`Cache-Control: no-cache`). The `.br` and `.gz` copies from [`compress: true`](/reference/vite-plugin#compress) are sent when the browser accepts them. Text without such a copy, a server route's answer included, is compressed as it's sent: Brotli, else gzip, as `Accept-Encoding` allows, with `Vary: Accept-Encoding`: a complete answer from 1 KB, one that streams whatever its size {since=0.46.0}. An event stream and an answer marked `Cache-Control: no-transform` are sent as they are. A server route's answer that's complete when it's sent, up to 1 MB (most pages), has a `Content-Length`; a bigger one, or one that streams (an `@await` page, an event stream) is sent in chunks as it comes. On `SIGTERM` it finishes the requests in flight, then exits.

## clarusjs mapper

The content mapper that lets TypeScript 7.1 read `.tscl` files. You don't run it: TypeScript starts it when your tsconfig names it (see [Editor setup](/guide/editor)), and it talks to TypeScript over stdin and stdout. It isn't listed in `clarusjs --help`, and isn't part of what 1.0 freezes.
