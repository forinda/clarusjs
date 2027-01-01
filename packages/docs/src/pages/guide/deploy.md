---
title: "Deploying"
group: "Build & deploy"
order: 3
description: "What vite build makes, and how to deploy it: any static host, Netlify, Vercel, Cloudflare, Node and Docker, with headers and environment variables."
---

# Deploying

<p class="td-lead">A site with only static pages is a folder of files, <code>dist/client</code>, that any host serves. Server routes need a host that runs code: an adapter writes what Netlify, Vercel or Cloudflare expect, and anywhere else runs <code>clarusjs serve</code>.</p>


## A site under a path {since=0.18.0}

Set Vite's `base` in `vite.config.ts` (`base: '/docs/'`), and write links as if the site were at the root: `/guide/routing`, `/logo.svg`. The base is added for you:

- **in templates and Markdown:** every root-relative URL attribute (`href`, `src`, `srcset`, `action`, `formaction`, `poster`, `cite`, `data`), whether written (`href="/guide"`) or bound (`[href]="link"`), in pages, components, islands and client routes alike;
- **in what clarusjs writes itself:** Vite's assets, the head tags from the plugin's `head` option, `h()` output, the 404 and 500 pages, headers, redirects and the sitemap;
- **in `navigate('/account')`**, and in `href()`.

A URL already under the base is left as it is, so `href()` and hand-written `/docs/…` links work too. For URLs built in code (`fetch()`, a link a script makes), use `withBase()` from `clarusjs/navigation`; `withoutBase()` does the reverse. Full URLs, `//host`, `#…` and relative paths are never changed.

- **The build warns** about a link outside the base on the same site (a sibling project on GitHub Pages is fine; set `links: { outside: 'off' }` to stop the warning), and about a route, public file or redirect that starts with the base itself (base `/about/` and a route `/about`, or `public/about/logo.png`): its links can't be told apart from the base's own. A route whose first segment is a parameter (`/[lang]/guide` under base `/en/`) is named too, for the value that would clash. `vite dev` warns at start as well.
- **A CDN base** (`base: 'https://cdn.example.com/'`) applies to Vite's assets only: pages stay at the site's root, so page links stay as written and the link checker checks them there.
- **Recipes:** a GitHub Pages project site end to end, assets from a CDN and a route named like the base are in [Deploying under a path](/guide/deploy-under-a-path).
- **Not rewritten:** URLs inside an inline `style` (`url(/x.png)`; in a stylesheet, Vite adds the base), `ping`, a preload's `imagesrcset`, and `<meta http-equiv="refresh">`. Write those with the base, or with `withBase()` in a script.

## What the build makes

`vite build` writes:

| Path | What |
|---|---|
| `dist/client/` | the site: every static page (`<path>/index.html`, and a copy at `<path>.html` {since=0.42.0} so static hosts serve it [without a trailing slash](/guide/seo#one-url-per-page)), `404.html`, the hashed JavaScript and CSS under `assets/`, and `public/`'s files |
| `dist/client/_headers` | your [headers](#headers), plus safe defaults, in the format Netlify and Cloudflare Pages read |
| `dist/client/_redirects` | your [redirects](/guide/routing), as 301s for the hosts that read it (each old path also gets a page that sends visitors on) |
| `dist/server/` | the handler for [server routes](/guide/rendering-modes) and endpoints, and for prerendering |

## Choosing a host

| Host | Static pages | Server routes | Setup |
|---|---|---|---|
| Any static host (GitHub Pages, S3, nginx, Caddy…) | yes | no | upload `dist/client` |
| [Netlify](#netlify) | yes | `netlify()` | `netlify.toml` |
| [Vercel](#vercel) | yes | `vercel()` | build command only |
| [Cloudflare](#cloudflare) | yes | `cloudflare()` | Pages, or `wrangler.jsonc` |
| [cPanel](#cpanel) (shared hosting, Apache or LiteSpeed) | yes | `cpanel()` | upload; a Node.js app for server routes |
| [Node](#node) (VPS, Fly.io, Render, Railway) | yes | yes | `clarusjs serve` |
| [Docker](#docker) | yes | yes | the Dockerfile below |

A site's pages are static unless the [`routes`](/reference/vite-plugin#routes) option makes some `'server'`. Endpoints (`.ts` files under `src/pages`) always run per request, so a site with one needs a host from the lower rows.

### Adapters {since=0.34.0}

The Netlify, Vercel, Cloudflare and cPanel adapters are in `@clarusjs/deploy`, one import per host. Each is a Vite plugin: add it next to `clarusjs()`. A build takes one adapter.

```sh
pnpm add -D @clarusjs/deploy
```

```ts [vite.config.ts]
import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import netlify from '@clarusjs/deploy/netlify'

export default defineConfig({ plugins: [clarusjs({ routes: { '/account/*': 'server' } }), netlify()] })
```

Before 0.34 an adapter was the plugin's `adapter` option (`adapter: 'netlify'`). It was deprecated in 0.34 and removed in 0.43 {since=0.43.0}: setting it is an error naming the plugin to add, and `clarusjs migrate --write` rewrites a literal one in `vite.config` for you. Adapters are built on clarusjs's plugin API: a host can ship its own adapter the same way (see [Plugins](/reference/plugins)).

## Any static host

Upload `dist/client`. A host should send `404.html` (with status 404) for unknown paths, and serve `<path>.html` at `<path>`. Most do both, and redirect `<path>/` to `<path>`, the one URL the canonical link and the sitemap give. The `.html` copy is a second URL for the same file: `clarusjs serve` answers it with a 301 to the page, and the `_headers` the build writes give a rule for a page's exact path (`/admin`) to its copy (`/admin.html`) as well. A server of your own that sends `dist/client` itself should do the same: redirect `<path>.html` to `<path>`, or match both in its header rules. For a site under a path, such as `example.com/docs/` or a GitHub Pages project site, set Vite's `base` (see [A site under a path](#a-site-under-a-path)). Then upload the folder's contents to that path.

The folder also holds an empty `.nojekyll`. GitHub Pages, deployed from a branch, runs Jekyll, which leaves out files whose names start with `_`, such as client routes' `__data.json`; this file turns Jekyll off. Other hosts ignore it. A `.nojekyll` of your own in `public/` is kept as it is.

On a server of your own, with nginx for example, serve the folder like this. With [`compress: true`](/reference/vite-plugin#compress), the `.br` and `.gz` copies are sent as they are:

```nginx [nginx.conf]
server {
  root /srv/my-site/dist/client;
  gzip_static on;
  location /assets/ {
    add_header Cache-Control "public, max-age=31536000, immutable";
  }
  location / {
    rewrite ^(/.+)/$ $1 permanent;
    try_files $uri $uri.html $uri/index.html =404;
  }
  error_page 404 /404.html;
}
```

nginx doesn't read `_headers` or `_redirects`, so write their lines in its config. For server routes, run [`clarusjs serve`](#node) and `proxy_pass` to it.

### Caddy

Caddy serves the folder the same way, and gets the site its HTTPS certificate on its own. `precompressed` sends the `.br` and `.gz` copies from `compress: true`, and `handle_errors` answers unknown paths with `404.html`:

```caddy [Caddyfile]
example.com {
  root * /srv/my-site/dist/client
  @slash path_regexp slash ^(/.+)/$
  redir @slash {re.slash.1}{?query} permanent
  try_files {path} {path}.html {path}/index.html
  header /assets/* Cache-Control "public, max-age=31536000, immutable"
  file_server {
    precompressed br gzip
  }
  handle_errors 404 {
    rewrite * /404.html
    file_server
  }
}
```

Like nginx, Caddy doesn't read `_headers` or `_redirects`: write them as `header` and `redir` lines. With server routes, let [`clarusjs serve`](#node) answer everything (files, headers and all) and put Caddy in front for HTTPS:

```caddy [Caddyfile]
example.com {
  reverse_proxy localhost:3000
}
```

## Netlify

For a static site, publish `dist/client`:

```toml [netlify.toml]
[build]
  command = "npm run build"
  publish = "dist/client"
```

For server routes, add `netlify()` from `@clarusjs/deploy/netlify` to `plugins`. The build then also writes `.netlify/v1/functions/clarusjs-server.mjs`, one function for every server route and endpoint, through Netlify's Frameworks API. Static files are served first. Netlify reads `_headers` and `_redirects` from the published folder itself.

Under a [base](#a-site-under-a-path), `netlify()` puts the function's paths under it and adds a rewrite to the end of `_redirects` (`/docs/* /:splat 200`), since Netlify serves `dist/client` at the site's root. Static and server routes then answer under the base; the same files also answer without it, so it also writes each `_headers` rule without the base, and those paths get the same headers.

Netlify serves a file before a plain `301` line in `_redirects`, and each old path of the [redirects](/guide/routing) option has a page that sends visitors on, so Netlify serves that page instead. With `netlify({ forceRedirects: true })` the build writes those lines as `301!`: the redirect wins, and visitors and crawlers get one real 301. Lines from your own `public/_redirects` stay as written.

In a monorepo, set the site's package directory, in Netlify's settings, to the folder with `vite.config.ts`, where the adapter writes its function, and don't also set Netlify's `base` to it. This site deploys that way:

```toml [netlify.toml]
[build]
  command = "pnpm install --frozen-lockfile && pnpm --filter @clarusjs/docs build"
  publish = "packages/docs/dist/client"
```

### Unknown addresses

Netlify sends `/404.html`, with status 404, for any address with no file and no function route. No `_redirects` rule is needed. If you see Netlify's own "Page not found" page, the site has no `src/pages/404.tscl` (see [Error pages](/guide/routing#error-pages)).

- **A server route or endpoint** that answers 404 (an unknown `[id]`, a catch-all with `status(404)`) renders `404.tscl` from the function itself, in the visitor's request.
- **A server-rendered 404 page** (`'/404': 'server'` in `routes`, or every route `'server'`): there is no `404.html`, so the function takes every path no file answers and renders `404.tscl` there, with status 404. Your `_redirects` rules still answer first (the function excludes their paths), except on a server route's own path, where the function always answered first. Under a [base](/guide/deploy-under-a-path) unknown paths still get Netlify's own page.
- **A section's own not-found page** (`src/pages/dashboard/[...rest].tscl`) must be a server route: a static site can only send the one `404.html`. See [A section's own not-found page](/guide/routing#a-sections-own-not-found-page).
- **Don't add `/* /index.html 200`**, the single-page-app fallback. It answers every unknown address with the home page and status 200, which search engines index as a duplicate of it (a soft 404).

## Vercel {since=0.17.0}

Add `vercel()` from `@clarusjs/deploy/vercel` to `plugins`. The build writes Vercel's Build Output API to `.vercel/output`: static files, one function for server routes, and routes for your headers, redirects and 404 page. Pages answer without the trailing slash, and the slash form is a 308 to them {since=0.42.0}.

```ts [vite.config.ts]
import vercel from '@clarusjs/deploy/vercel'

plugins: [clarusjs({ routes: { '/account/*': 'server' } }), vercel()]
```

With a server-rendered 404 page (`'/404': 'server'`), what no file or server route answers goes to the function, which renders `404.tscl` with status 404.

Vercel aborts `request.signal` when the visitor goes away only for functions opted in with `supportsCancellation`, a setting Vercel documents for `vercel.json`, not for the build output clarusjs writes. Until that's supported, a page on Vercel runs to the end even after its visitor has left.

In the Vercel project, set the build command to `vite build` (or `npm run build`) and leave the output directory empty: Vercel uses `.vercel/output` when it's there. Add `.vercel` to `.gitignore`. A fully static site needs no adapter: set the output directory to `dist/client` instead.

## Cloudflare {since=0.17.0}

Add `cloudflare()` from `@clarusjs/deploy/cloudflare` to `plugins`. The build adds a worker for server routes to `dist/client`, and Cloudflare serves everything else as static files, with your headers and redirects.

With [fragment navigation](/guide/fragment-navigation) on, the build also adds two rules to `_redirects` (after your exact redirects, before the rest) that serve each `index.frag.html` as it is. Cloudflare otherwise answers a `.html` path with a redirect to the path without it, and a fragment request doesn't follow redirects, so every navigation would load the whole page. On Workers this holds for the default `html_handling` and `drop-trailing-slash`; with `"html_handling": "none"` in your wrangler config the files are served as they are and the build adds no rules; `force-trailing-slash` redirects fragments either way, so fragment navigation needs another setting.

```ts [vite.config.ts]
import cloudflare from '@clarusjs/deploy/cloudflare'

plugins: [clarusjs({ routes: { '/account/*': 'server' } }), cloudflare()]
```

**Pages:** set the build command to `vite build` and the output directory to `dist/client`, or run `wrangler pages deploy dist/client`. Turn on the `nodejs_compat` compatibility flag, because the server uses `AsyncLocalStorage`, and `enable_request_signal`, so that `request.signal` aborts when the visitor goes away and a page stops between its steps. A compatibility date of 2026-11-17 or later has it on by default.

**Workers:** point a `wrangler.jsonc` at the same folder. `run_worker_first` sends the server routes to the worker, and everything else is served as a static file:

```jsonc [wrangler.jsonc]
{
  "name": "my-site",
  "main": "dist/client/_worker.js/index.js",
  "compatibility_date": "2025-09-01",
  "compatibility_flags": ["nodejs_compat", "enable_request_signal"],
  "assets": { "directory": "dist/client", "binding": "ASSETS", "run_worker_first": ["/account/*"] }
}
```

With a server-rendered 404 page (`'/404': 'server'`), `_routes.json` sends every path to the worker on Pages (all but `/assets/*`, unless a server route is under `/assets`), which serves the static files itself and renders `404.tscl` for the rest. Page views then count as worker requests. A Worker with static assets already sends what no file answers to the worker.

A site with no server routes (and no base) gets no worker: deploy the folder as static assets alone. `not_found_handling` sends `404.html` for unknown paths; without it they get an empty 404. (With a worker, an unknown path goes to the worker, which answers with the 404 page itself.)

```jsonc [wrangler.jsonc]
{
  "name": "my-site",
  "compatibility_date": "2025-09-01",
  "assets": { "directory": "dist/client", "not_found_handling": "404-page" }
}
```

Under a base (`base: '/docs/'`), Cloudflare serves the folder at the site's root, so the worker takes the base's requests and serves its files without it. That holds even for a static site. On Workers, send the whole base to the worker first. Workers serve a matching file before running the worker, so without this, a page whose own route is `/docs/about` (the file `docs/about/index.html`) would answer `/docs/about/` instead of `/about`'s page:

```jsonc [wrangler.jsonc]
{
  "name": "my-site",
  "main": "dist/client/_worker.js/index.js",
  "compatibility_date": "2025-09-01",
  "compatibility_flags": ["nodejs_compat", "enable_request_signal"],
  "assets": { "directory": "dist/client", "binding": "ASSETS", "run_worker_first": ["/docs", "/docs/*"] }
}
```
 The same happens when a site has more server routes than Pages' 100 routing rules allow: the worker then takes every request.

On Cloudflare, `process.env` holds the project's variables and secrets (with `nodejs_compat` and a compatibility date from 2025-04-01 on), so server code reads them as on any host. See [Environment variables](/guide/environment-variables). Bindings that aren't strings (an R2 bucket, KV, D1) reach a `load()`, a guard or an endpoint as [`platform.env`](/reference/server#platform), and [`waitUntil()`](/guide/background-work) keeps work going after the answer is sent.

### The worker's other exports {since=0.46.0}

A Worker does more than answer requests: a `scheduled()` handler runs on its Cron Triggers, `queue()` takes a queue's messages, and a Durable Object class it exports holds state (a chat room, a counter) that every request reaches. Put them in a module of your own and name it in `cloudflare({ worker })`. The build bundles it with the server, so it imports your own modules, and the generated worker exports what it does beside its own `fetch`:

```ts [src/worker.ts]
import { DurableObject } from 'cloudflare:workers'
import { runDueJobs } from './server/jobs.ts'
import { store, tasks } from './server/store.ts'

// A class the worker exports: bind it in wrangler.jsonc, reach it from an endpoint as platform.env.COUNTER
export class Counter extends DurableObject {
  async fetch() {
    const n = ((await this.ctx.storage.get<number>('n')) ?? 0) + 1
    await this.ctx.storage.put('n', n)
    return Response.json({ n })
  }
}

export default {
  // Cron Triggers call it: the jobs run in the worker itself, no endpoint and no key
  async scheduled(_controller: ScheduledController, _env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runDueJobs(store, tasks))
  },
} satisfies ExportedHandler<Env>
```

```ts [vite.config.ts]
plugins: [clarusjs(), cloudflare({ worker: 'src/worker.ts' })]
```

```jsonc [wrangler.jsonc]
{
  "name": "my-site",
  "main": "dist/client/_worker.js/index.js",
  "compatibility_date": "2025-09-01",
  "compatibility_flags": ["nodejs_compat", "enable_request_signal"],
  "assets": { "directory": "dist/client", "binding": "ASSETS", "run_worker_first": ["/api/*"] },
  "triggers": { "crons": ["*/5 * * * *"] },
  "durable_objects": { "bindings": [{ "name": "COUNTER", "class_name": "Counter" }] },
  "migrations": [{ "tag": "v1", "new_sqlite_classes": ["Counter"] }]
}
```

- **Workers only:** Pages runs a worker's `fetch` and nothing else (no Cron Triggers, no queue consumers, no Durable Object classes of its own). Deploy as a Worker with static assets.
- **No `fetch` of its own:** the adapter's answers the site. A module that exports one stops the worker from starting, with a message naming it.
- **`cloudflare:` modules** (`cloudflare:workers`, `cloudflare:email`) are the runtime's: the build leaves them out of the bundle.
- **Types:** `ExportedHandler`, `ScheduledController`, `MessageBatch`, `WebSocketPair` and your bindings' `Env` come from `wrangler types`, which writes `worker-configuration.d.ts` from `wrangler.jsonc`: add it to `tsconfig.json`'s `include`, and run it again when the bindings change.
- **Built as a server program:** it's written to `dist/server/cloudflare-worker.mjs` beside the page server, as an [`entries`](/reference/vite-plugin#entries) program is, so it shares the server's modules with it.

#### A chat room

A Durable Object holds a room's sockets, and the runtime keeps them open between messages (hibernation), so a quiet room costs nothing. An endpoint is the room's door: the site lets the visitor in, then hands the upgrade to the room, and the room's `101` answer goes back to the browser as it is:

```ts [src/worker.ts]
import { DurableObject } from 'cloudflare:workers'

export class Room extends DurableObject {
  async fetch() {
    const [client, server] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(server)
    return new Response(null, { status: 101, webSocket: client })
  }
  // One visitor's message, to everyone in the room
  webSocketMessage(_ws: WebSocket, message: string | ArrayBuffer) {
    for (const socket of this.ctx.getWebSockets()) socket.send(message)
  }
}
```

```ts [src/pages/api/room/[name].ts]
import { defineHandler, error } from 'clarusjs/server'

export const GET = defineHandler(({ params, request, locals, platform }) => {
  if (request.headers.get('upgrade') !== 'websocket') return error(426)
  if (!locals.user) return error(401) // the session src/server.ts found, not the cookie's presence
  const { ROOM } = platform!.env
  return ROOM.get(ROOM.idFromName(params.name)).fetch(request)
})
```

`locals.user` is who the [session](/guide/auth) says the visitor is, set by `src/server.ts`. Bind `ROOM` to the class in `wrangler.jsonc`, as `COUNTER` above. An upgrade is checked as a write is: one from another site gets a 403 before the endpoint runs. The page opens it with ``new WebSocket(`wss://${location.host}/api/room/lobby`)``.

## cPanel

Shared hosting run by cPanel serves `public_html` with Apache or LiteSpeed. Add the adapter:

```ts [vite.config.ts]
import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import cpanel from '@clarusjs/deploy/cpanel'

export default defineConfig({ plugins: [clarusjs(), cpanel()] })
```

**A static site:** `vite build` writes `dist/client/.htaccess`. Upload what's in `dist/client` (the `.htaccess` too: file managers hide dot files) to `public_html`, or under a [base](#a-site-under-a-path) to its folder (`public_html/docs` for `/docs/`). The `.htaccess` carries:

- your [headers](#headers) and the defaults, and your static [redirects](/reference/vite-plugin#redirects) as 301s (a `public/_redirects` line with `*` or `:name` is left out);
- pretty URLs: `/about` serves `about/index.html`, and `/about/` redirects to `/about`;
- the 404 page, when the site has one.

It uses only what Apache 2.4 and LiteSpeed share: `mod_rewrite`, `mod_headers` and `ErrorDocument`.

**A site with server routes or endpoints** runs as a Node app: the build also writes `dist/app.cjs`, which serves the whole site as [`clarusjs serve`](#node) does. In cPanel, open **Setup Node.js App** and create an application:

1. **Application root:** the folder you upload the project to (with `package.json` and `dist/`; leave out `node_modules`).
2. **Application URL:** the domain, and the base's path if the site has one.
3. **Application startup file:** `dist/app.cjs`.
4. Add the environment variable `ORIGIN` with the site's address (`https://example.com`): requests reach the app through Apache, so the [`Host` header](#node) isn't to be trusted.
5. Press **Run NPM Install**, then **Restart**. Do both again after uploading a new build.

In production mode, cPanel's install leaves out `devDependencies`: keep `clarusjs` (where [Getting started](/guide/getting-started) adds it) and the packages your server code imports in `dependencies`. `vite` stays in `devDependencies`: the running site never loads it, so the install leaves it out, with rolldown and lightningcss {since=0.39.0} (`clarusjs` alone installs in about 3 MB).

cPanel writes its own Passenger lines into `public_html/.htaccess` for the app; the app serves the static files too, so don't upload `dist/client` there.

### Uploads {since=0.39.0}

`cpanelStorage()` gives server code a folder for uploaded files, `app.files`, kept outside the project you deploy: a new build keeps the files, and cPanel's backups include them.

```ts [vite.config.ts]
import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'
import cpanel, { cpanelStorage } from '@clarusjs/deploy/cpanel'

export default defineConfig({ plugins: [clarusjs(), cpanel(), cpanelStorage()] })
```

```ts [src/pages/api/avatar.ts]
import { app, defineHandler } from 'clarusjs/server'
import { z } from 'zod'

const MAX = 2 * 1024 * 1024
const body = z.object({ file: z.instanceof(File).refine((f) => ['image/png', 'image/jpeg'].includes(f.type)).refine((f) => f.size <= MAX) })

export const POST = defineHandler({ body, bodyLimit: MAX + 64 * 1024 }, async ({ body }) => {
  const key = `avatars/${crypto.randomUUID()}.${body.file.type === 'image/png' ? 'png' : 'jpg'}` // the server picks the name
  await app.files.put(key, body.file)
  return { url: app.files.url(key) } // /uploads/avatars/….png
})
```

- **Where:** `UPLOADS_DIR`. By default `~/public_html/uploads` on a cPanel account, so Apache serves the files itself, and `./.uploads` on your machine.
- **Served from:** `UPLOADS_URL`, `/uploads` by default. On your machine, and wherever Apache doesn't answer first, one route serves them:

  ```ts [src/pages/uploads/[...path].ts]
  import { app, type RequestHandler } from 'clarusjs/server'

  export const GET: RequestHandler = ({ params, request }) => app.files.respond(params.path!, request)
  ```

  `respond()` sends the file with its type, `Range` support and the same protective headers as below.
- **The folder's `.htaccess`,** written when the app first uses `app.files`, keeps uploads from running: PHP and other scripts are refused, by an extension anywhere in the name (`shell.php.jpg` too, which some servers run as PHP), and `put()` refuses such names in the first place; there's no folder listing, HTML, SVG and XML are sent as downloads, and every file gets `X-Content-Type-Options: nosniff` and `Content-Security-Policy: sandbox`. It's rewritten while its first line is clarusjs's; remove that line to keep your own.
- **A media subdomain is safer still:** in cPanel, add a subdomain (`media.example.com`) whose document root is the uploads folder, and set `UPLOADS_URL=https://media.example.com`. User files then live on their own origin.
- **Limits:** `UPLOADS_MAX` caps a file, in bytes. Your plan's disk quota and file count still apply, and so do the checks [every upload needs](/guide/uploads#checks-every-upload-needs).
- **Listing:** `app.files.list({ prefix: 'avatars/' })` gives the files under a prefix, a page at a time; `get`, `getStream`, `stat`, `exists` and `delete` do the rest. A file's type comes from its extension.

It works on any Node host with a lasting disk (a VPS, a Docker volume), with or without `cpanel()`.

## Node {since=0.17.0}

On any host that runs Node (a VPS, Fly.io, Render, Railway, a container), build, then serve:

```sh
vite build
clarusjs serve          # $PORT (default 3000), $HOST (default 0.0.0.0)
```

**Set the site's address.** A server route sees `request.url`, and its origin comes from, in order: `--origin` (or `serve({ origin })`), `$ORIGIN`, your config's [`site.url`](/guide/seo), and last the request's `Host` header. The client chooses that header, so a route that builds a URL from `request.url` (`fetch(new URL('/api/x', request.url))`) should run with one of the others set:

```sh
ORIGIN=https://example.com clarusjs serve
```

Set it behind a proxy that ends HTTPS (nginx, Caddy) too: otherwise the request's origin is `http://…`, a browser's `POST` from `https://…` doesn't match it, and [endpoints](/reference/server#endpoints) refuse every write with a `403`. The server logs a hint, once, when it refuses a write for this reason.

**Without an address, only known hosts are served.** With none of those set, the `Host` header is the site's address, so `clarusjs serve` answers only `localhost` (and `*.localhost`), IP addresses (a health check on `127.0.0.1` or a container's IP works), and the names in `allowedHosts`; any other host gets a `403`. Otherwise a page on another site, whose DNS name points at your server, could read it as if it were the site. The rules are Vite's [`server.allowedHosts`](https://vite.dev/config/server-options#server-allowedhosts): a leading `.` allows subdomains too, and `*` allows any host. Setting an address is simpler, and then any `Host` is served, as a proxy may send its own.

```sh
clarusjs serve --allowed-hosts example.com,.example.org
ALLOWED_HOSTS=example.com clarusjs serve # the same, from the environment
```

**Request bodies are capped at 1 MB.** A larger declared body is answered `413` before any route reads it, and one streamed past the limit is answered `413` too while the route is still reading it (a route that has already started its answer, streaming the body back, can only end that answer early). Raise it for the whole site with the plugin's [`api.bodyLimit`](/reference/vite-plugin#apibodylimit) (bytes), or at run time with `BODY_LIMIT`, which wins over it: `BODY_LIMIT=10485760 clarusjs serve`; any other value (`10MB`, `0`) stops the server at startup with an error. The dev server and `vite preview` use the same limit. Serverless hosts apply their own.

`clarusjs serve` serves `dist/client`'s files, sends [server routes](/guide/rendering-modes) and endpoints to the built handler, and applies your [headers](#headers). Hashed assets are cached for a year, and pages are revalidated by their ETag. It needs only `dist/` and the app's dependencies at runtime. To mount the site in a server of your own, use `createListener()`:

```ts
import { createServer } from 'node:http'
import { createListener } from 'clarusjs/node'

const site = await createListener('.') // the folder with dist/
createServer((req, res) => {
  if (req.url === '/healthz') return res.end('ok')
  site(req, res)
}).listen(3000)
```

To run the site inside Express, Fastify, Koa, Hono, Bun or Deno, next to routes of your own, see [Your own server](/guide/own-server).

**Timeouts:** a request has 30 seconds to arrive whole (`requestTimeout`; since 0.41.0, Node's own default is 300), as long for its headers (`headersTimeout`: Node takes 60 seconds or the request's limit, if less, so `REQUEST_TIMEOUT=300000` gives 60 and `0` none), and an idle connection closes after 5 (`keepAliveTimeout`). A handler that runs long isn't stopped. Raise the first with [`REQUEST_TIMEOUT`](/guide/environment-variables) (`REQUEST_TIMEOUT=300000` for big uploads on slow links); Node checks it every 5 seconds. `MAX_CONNECTIONS` caps the connections open at once (none by default; Node closes the ones past it), for a server with no proxy in front to limit them. `serve()` from `clarusjs/node` returns the `http.Server`, so you can change the others there. On your own server with `createListener()`, they are your server's.

**Memory** {since=0.46.0}**.** A Node server's heap grows with how fast it allocates, not only with what it keeps. Under steady load, V8 enlarges its young generation to its maximum and promotes what's still in use mid-request, so a server that idles near 70 MB can stay near 250 MB after a burst of 50 connections, ready for the next. It isn't a leak: nothing builds up from one burst to the next. To fit a small container, cap the heap:

```sh
NODE_OPTIONS="--max-semi-space-size=8 --max-old-space-size=192" clarusjs serve
```

On a benchmark site, `--max-semi-space-size=8` took the peak from 257 MB to 205 MB for about 4% of its throughput, and `--max-old-space-size` bounds the rest (it cost about 11% there). Memory outside the heap (the program's code, socket buffers) comes on top: leave room for it, and measure your own pages under your own load.

## Docker {since=0.17.0}

A two-stage image: the first stage builds with the dev dependencies, and the second runs [`clarusjs serve`](#node) with only the production ones. Put `clarusjs` in `dependencies`, not `devDependencies`, because the built server imports it at runtime. Commit `package-lock.json` (run `npm install` once if you haven't): `npm ci` installs exactly what it lists, and fails without it.

```dockerfile [Dockerfile]
# A clarusjs site in a container: built with the dev dependencies, run with only the production ones.
#   docker build -t my-site . && docker run -p 3000:3000 my-site
# clarusjs is a dependency (not a devDependency): the built server imports it at runtime.
# package-lock.json must be committed (run npm install once): npm ci installs exactly what it lists.
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node_modules/.bin/clarusjs", "serve"]
```

```text [.dockerignore]
node_modules
dist
.git
.env*
```

```sh
docker build -t my-site .
docker run -p 3000:3000 my-site
```

It listens on `$PORT` (3000) on every interface, runs as the unprivileged `node` user, and reports itself healthy while `/` answers. On `docker stop` it finishes the requests in flight, then exits.

### With pnpm

The same two stages with pnpm. Corepack installs the pnpm version named by `packageManager` in `package.json`, and a BuildKit cache mount keeps pnpm's store between builds, so an unchanged lockfile installs from the cache:

```dockerfile [Dockerfile.pnpm]
# The same image with pnpm: a store cache between builds, and only production dependencies in the image.
#   docker build -f Dockerfile.pnpm -t my-site . && docker run -p 3000:3000 my-site
# pnpm-lock.yaml must be committed; package.json's "packageManager" picks the pnpm version (corepack).
FROM node:24-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /app

FROM base AS build
COPY package.json pnpm-lock.yaml ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
COPY . .
RUN pnpm build && pnpm prune --prod

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node_modules/.bin/clarusjs", "serve"]
```

### In a pnpm workspace

In a monorepo, build the site in the repository. `pnpm deploy` then writes a folder with the site's package and its production dependencies, with workspace packages copied in rather than linked, and the image takes that folder as it is:

```dockerfile [Dockerfile.pnpm-monorepo]
# A site in a pnpm workspace (apps/my-site here): build in the repo, then `pnpm deploy` copies the site's package with
# its production dependencies only (workspace packages copied in, not linked) into a folder the image takes as is.
#   docker build -f Dockerfile.pnpm-monorepo -t my-site .   (from the repo root)
# pnpm-workspace.yaml needs `injectWorkspacePackages: true` for pnpm deploy (pnpm 10 and later).
FROM node:24-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable

FROM base AS build
WORKDIR /repo
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
# my-site... : the site and the workspace packages it depends on, those first.
RUN pnpm --filter "my-site..." build
RUN pnpm --filter my-site deploy --prod /deploy && cp -r apps/my-site/dist /deploy/dist

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY --from=build /deploy ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node_modules/.bin/clarusjs", "serve"]
```

`pnpm deploy` needs `injectWorkspacePackages: true` in `pnpm-workspace.yaml` (pnpm 10 and later). `--filter "my-site..."` builds the site's workspace dependencies before the site. Keep `node_modules` and the apps' `dist` folders out of the build context with `.dockerignore`. All three Dockerfiles are in [examples/docker](https://github.com/forinda/clarusjs/tree/main/examples/docker), and CI builds and runs each one.

The example tracks no lockfile, so copy it into your own project and run `npm install` (or `pnpm install`) once before the first `docker build`. It depends on the published `clarusjs`, and a lockfile would pin a version. CI tests this checkout's code instead: [`scripts/docker-smoke.sh`](https://github.com/forinda/clarusjs/blob/main/scripts/docker-smoke.sh) packs `clarusjs` from the checkout and points the example's `clarusjs` dependency at that tarball. It then generates a lockfile for it (`npm install --package-lock-only`, or `pnpm install --lockfile-only`) and adds the tarball to the Dockerfile's `COPY`, in a temporary copy. Those are its only changes to the files above.

## Headers {since=0.17.0}

Set response headers in the plugin's [`headers`](/reference/vite-plugin#headers) option. The build writes them to `_headers`. Netlify and Cloudflare Pages read that file as it is for static files, and the Netlify function and the Cloudflare worker apply it to the responses they make (a header a route sets itself wins). `clarusjs serve` and `vite preview` apply it, and the Vercel adapter turns it into routes. `vite dev` applies the rules too {since=0.36.0}, to pages, endpoints and `public/` files (not Vite's own module responses), except `Cache-Control` (dev's files change under one name, so they revalidate), `Content-Security-Policy` (dev's pages load Vite's client, which a built site's policy blocks) and `Access-Control-*` (CORS in dev is Vite's `server.cors`). Every site already sends `X-Content-Type-Options: nosniff`, a `Referrer-Policy`, and immutable caching for hashed assets. A pattern applies to its path with and without the trailing slash, and its case is ignored.

Set `Strict-Transport-Security` and the like there. For a Content-Security-Policy, use the `csp` option below.

Every pattern that matches a path applies, and a header that several of them set has their values joined, separated by a comma: that's how Netlify and Cloudflare read `_headers`. So `headers: { '/*': { 'Cache-Control': 'no-cache' } }` joins the hashed assets' own `Cache-Control`. Every `/assets/` file then gets `public, max-age=31536000, immutable, no-cache`, and each browser and cache reads that contradiction its own way. A sub-path can't opt out either: `/*` public plus `/account/*` private gives `public, max-age=600, private, no-store`. Give each path one `Cache-Control`, from patterns that don't overlap (`/blog/*`, `/account/*`). `vite build` warns about two patterns that set it on a shared path, such as `/*` with any other, or `/:lang/*` with `/en/*`. It tests one sample path per pattern, so it can miss a pair: `/:lang/docs/*` and `/en/*` share `/en/docs/x` but go unwarned. A quiet build doesn't prove each path gets one `Cache-Control`.

### Caching files from public/

Only Vite's hashed assets (`/assets/*`) are cached for a year. Files in `public/` keep their names, so they get the host's default, which on Netlify is to revalidate on every load. For fonts this shows: with `font-display: swap`, a page draws in fallback fonts until every font's revalidation comes back.

Load a font from CSS under `src/` with a relative `url()` and Vite hashes it into `/assets/`. To preload it, give `<link rel="preload">` its path relative to the component {since=0.32.0}: the build writes the hashed URL there, the same file the CSS loads.

```html
<cl-head>
  <link rel="preload" as="font" type="font/woff2" crossorigin href="../fonts/brand.woff2">
</cl-head>
```

A preload's `href` that starts with `./` or `../` is resolved this way when the file is there, relative to the component. Otherwise it stays as written, a URL relative to the page, and one that starts with `/` is a file in `public/`. A font that stays in `public/` can be cached with a `headers` rule:

```ts
clarusjs({
  headers: { '/fonts/*': { 'Cache-Control': 'public, max-age=31536000, immutable' } },
})
```

Browsers then keep the file for a year without asking again, so give a changed font a new name. `vite build` warns about a `<link rel="preload" as="font">` that points at a file in `public/` which no rule caches.

### Content-Security-Policy {since=0.25.0}

The [`csp`](/reference/vite-plugin#csp) option adds a policy to `_headers`' `/*` rule, so it reaches every target the same way:

```ts
clarusjs({
  csp: {
    // Each directive given replaces the default's sources
    directives: { 'img-src': ["'self'", 'data:', 'https://images.example'] },
    // reportOnly: true sends Content-Security-Policy-Report-Only: the console reports violations, nothing is blocked
  },
})
```

The default policy allows only the site itself: `default-src`, `script-src`, `style-src`, `font-src` and `img-src` (plus `data:`) are `'self'`, `object-src` is `'none'`, and `base-uri`, `form-action` and `frame-ancestors` are `'self'`. Under a CDN [base](/guide/deploy-under-a-path), the CDN's origin is allowed for assets too.

- **Inline scripts and styles** in the built pages are allowed by their hashes, added to `script-src` and `style-src`: a `<script inline>` (a theme script that runs before the first paint), a `head.tags` script, and the small style each page carries for islands. Nothing needs `'unsafe-inline'`. JSON scripts (island data, JSON-LD) are data, which a policy doesn't block.
- **`style=""` attributes** are allowed (`style-src-attr 'unsafe-inline'`): they can't be hashed one by one, and code highlighters write them. Style bindings (`[style.x]`) don't depend on it: the browser writes them through CSSOM, which a policy doesn't govern.
- **Pages the build doesn't render** aren't hashed: an inline script that only a server route or a client page writes needs its hash in `directives` (`'sha256-…'`; the console prints it when the policy blocks the script).
- **Other origins** your pages load from (fonts, analytics, images) go in their directive.

Set either `csp` or a `Content-Security-Policy` in `headers`, not both: the build stops if it finds both. Start with `reportOnly: true` and read the console on a few pages before enforcing it.

## Environment variables

Server code reads `process.env`, and the browser gets only `VITE_` variables, which are written into the JavaScript at build time. See [Environment variables](/guide/environment-variables).

| Host | Where they go |
|---|---|
| Netlify, Vercel | the project's environment variables settings, for builds and functions |
| Cloudflare | the project's variables and secrets (`process.env` with `nodejs_compat`) |
| Node | the process's environment, or `node --env-file=.env node_modules/.bin/clarusjs serve` |
| Docker | `docker run -e NAME=value`, or `--env-file` |

A variable a prerendered page reads is read once, when the site builds: set it for the build too, and build again when it changes.

## Report errors {since=0.26.0}

In production, an error on the server goes to its log, and the visitor gets the [500 page](/guide/routing#error-pages). To send it to an error tracker too, export `handleError` from `src/server.ts`:

```ts
// src/server.ts
import type { HandleError } from 'clarusjs/server'

export const handleError: HandleError = async ({ error, request, locals }) => {
  Sentry.captureException(error, { extra: { url: request.url, user: locals.user?.id } })
  await Sentry.flush(2000)
}
```

It gets the error, the request and the request's `locals`, and hears every unexpected error: a `load()`, render, guard, endpoint or `handle()` that throws.

- **Visitors still get the 500,** with nothing of the error in it.
- **Each error is reported once,** and the 500 waits for `handleError()`, so a serverless function can flush its reports first.
- **Not for a 404.**
- **It runs in development too,** before the dev server shows the error.

See [handleError()](/reference/server#handleerror) in the server reference.
