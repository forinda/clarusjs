---
title: "Vite plugin"
group: "APIs"
order: 2
description: "The clarusjs Vite plugin: its routes option, and what it does in dev, build and preview."
---

# Vite plugin

## clarusjs()

```ts
clarusjs(options?: ClarusOptions): Plugin
```

The plugin. It compiles `.tscl` files, serves pages in development, and on `vite build` builds the browser code, the server and the prerendered pages.

```ts
import { defineConfig } from 'vite'
import clarusjs from 'clarusjs/vite'

export default defineConfig({ plugins: [clarusjs()] })
```

Every option is optional. The sections below describe each one.

## routes

**Type:** `Record<string, 'static' | 'server' | 'client'>` · **Default:** `{}` (every route is static)

When each route renders. Keys are paths (`/about`) or folders (`/account/*`, which also matches `/account`); the most specific one wins. An unknown mode, or a pattern that doesn't start with `/`, stops the build. See [Rendering modes](/guide/rendering-modes).

```ts
clarusjs({ routes: { '/account/*': 'server' } })
```

## layouts

**Type:** `{ layout: string; include?: string[]; exclude?: string[] }[]` · **Default:** `[]`

Layouts chosen by route. `layout` is the file, from the app root (`'/src/layouts/site.tscl'`; `'./src/…'` is the same, and any other relative path is a config error). `include` and `exclude` are route patterns written as in [`routes`](#routes); `include` defaults to every route, and `exclude` wins over it. Config layouts go outermost, in the order written, around the [folder layouts](/guide/layouts#folder-layouts) (`+layout.tscl`). A page with `@layout none` gets neither. See [Layouts in the config](/guide/layouts#layouts-in-the-config).

```ts
clarusjs({ layouts: [{ layout: '/src/layouts/site.tscl', exclude: ['/embed/*'] }] })
```

## pages {since=0.30.0}

**Type:** `{ dir: string; prefix?: string }[]` · **Default:** `[{ dir: 'src/pages' }]`

The folders your pages come from, each from the app root. A `prefix` mounts a folder's routes under it: with `{ dir: 'src/marketing', prefix: '/promo' }`, `src/marketing/sale.tscl` is `/promo/sale`. Each folder holds pages, [layouts](/guide/layouts#folder-layouts), [guards](/guide/auth#guarding-a-folder) and endpoints, as `src/pages` does. Folders can't overlap, a `prefix` is a plain path (no `[param]`), and two files of one route, in one folder or two, stop the build. See [Other page folders](/guide/routing#other-page-folders).

```ts
clarusjs({ pages: [{ dir: 'src/pages' }, { dir: 'src/marketing', prefix: '/promo' }] })
```

## components

**Type:** `{ dirs?: string[]; auto?: boolean; libraries?: (string | { from: string; prefix?: string })[] }` · **Default:** `{ dirs: ['src/components', 'src/layouts'], auto: true }`

[Automatic imports](/guide/components#automatic-imports): a kebab-case `.tscl` file under `dirs` is used by its name, without `@import` (`src/components/forms/text-field.tscl` is `<forms-text-field>`, and `<text-field>` when no other component has that name). `auto: false` turns it off, libraries included. `libraries` lists installed [component libraries](/guide/components#components-from-libraries), by package name, or with the tag prefix you want instead of the library's own; your own components win over theirs.

```ts
clarusjs({ components: { dirs: ['src/components', 'src/ui'], libraries: ['@clarusjs/ui-primitives'] } })
```

## adapter

**Removed** {since=0.43.0}

::: warning Removed
Deprecated in 0.34, removed in 0.43: setting `adapter` is an error. The adapters are plugins in `@clarusjs/deploy`: `import netlify from '@clarusjs/deploy/netlify'`, then `plugins: [clarusjs(), netlify()]` (see [Adapters](/guide/deploy#adapters)). `clarusjs migrate --write` rewrites a literal `adapter: 'netlify'` in `clarusjs({ ... })` for you; one that comes from a spread or a variable you move by hand ([CLI](/reference/cli)).
:::

## fragments

**Type:** `boolean` · **Default:** `false`

Fragment navigation. Every static and server page also answers at `<path>/index.frag.html`: its `<title>` and the element marked `data-cl-swap` (or its `<body>`). `vite build` writes those files next to each static page; server routes serve them from the handler (and, on Netlify, from the function).

## links

**Type:** `{ pages?: 'error' | 'warn' | 'off'; anchors?: 'error' | 'warn' | 'off'; outside?: 'error' | 'warn' | 'off'; strict?: boolean; ignore?: string[]; clientHash?: string[] }` · **Default:** `{ pages: 'error', anchors: 'warn', outside: 'warn' }`

Link checking after `vite build` has written every page. `pages`: links to a page or file that doesn't exist. `anchors`: links to a `#id` the target page doesn't have (pages rendered in the browser are skipped). `outside`: same-site links outside the base. Each problem names the source file and line, with the closest match suggested. `strict: true` makes warnings fail the build too.

`ignore` {since=0.21.0} lists path prefixes that another build serves on the same site, left unchecked: archived docs versions added after this build (`ignore: ['/v1/']`), written without the base. This site uses it for its own archived versions.

`clientHash` {since=0.32.0} lists pages whose `#hash` is their own, not an anchor: a share link that carries the page's state (`/composer#eyJ0…`), or a hash the page reads to pick a tab. Links to these pages are still checked, but their hashes aren't. It takes route patterns, as in [`routes`](#routes): `clientHash: ['/composer', '/gallery/*']`. Unlike `ignore`, `/composer` doesn't also match `/composer-old`.

## lint

**Type:** `Record<string, 'warn' | 'error' | 'off'>` · **Default:** `'warn'`, except `'error'` for `factory-shadow` and `server-env-in-browser`

Each template lint rule's level in `clarusjs check`, by rule name. Your own rules from `lintRules` are set here too. See [Lint](/guide/lint#warnings-and-errors).

```ts
clarusjs({ lint: { 'img-alt': 'error', 'unused-input': 'off' } })
```

## lintRules

**Type:** `{ name: string; check(context): void }[]` (`LintRuleDef[]` from `clarusjs/compiler`)

The project's own lint rules, run by `clarusjs check` beside the built-in ones. See [Writing a rule](/guide/lint#writing-a-rule).

```ts
clarusjs({ lintRules: [noInlineStyle] })
```

## redirects

**Type:** `Record<string, string>`

Paths that moved: `{ '/old': '/new' }`. Each old path starts with `/` and can't be a page; the target is a site path (the base is added) or a full URL. `vite build` writes a page at each old path that sends visitors on, and a `_redirects` line for each (after any in `public/_redirects`), which Netlify and Cloudflare Pages answer with a real `301`. The dev server answers `301` too. See [Redirects](/guide/routing#redirects).

```ts
clarusjs({ redirects: { '/docs': '/guide/getting-started' } })
```

## head

**Type:** `{ titleTemplate?: string; tags?: [tag, attrs, content?][]; jsonLd?: object | object[] }`

Every page's `<head>`. `titleTemplate` (`'%s · Site'`) wraps the document's `<title>`, a page's `<cl-head>` `<title>` (since 0.38; `template="false"` keeps one as written) and a layout's `<cl-head>` `<title template>`. `tags` (`['meta', { name: 'theme-color', content: '#fff' }]`) go on every page, unless the page has its own tag with the same key: `title`, `meta` by `name`, `property`, `charset` or `http-equiv`, the canonical `link`, `base`.

Each tag is a list, `['meta', { name: 'description', content: 'Hello' }]`, not an object: one written another way is a config error naming its place (`head.tags[0]`), in `vite dev`, `vite build` and `clarusjs check` {since=0.45.0}.

A `meta` name's `media` is part of its key, so a light and a dark `theme-color` are two tags: `['meta', { name: 'theme-color', content: '#fff', media: '(prefers-color-scheme: light)' }]` and the same with `media: '(prefers-color-scheme: dark)'`. A page's tag replaces only the one with the same `media` (one without `media` replaces only the one without).

A page adds its own tags anywhere in its template with `<cl-head>…</cl-head>`: they move into the `<head>` and win over the site's. A `<title>` there gets `titleTemplate` (since 0.38; `<title template="false">` keeps it as written); a layout's `<cl-head>` `<title>` is used as written unless it has `template`. For anything else, export `transformHead(head, page)` from `src/head.ts`: it gets the head's HTML and `{ route, path }`, and returns the new HTML.

`jsonLd` (an object or a list) adds schema.org structured data to every page, one `<script type="application/ld+json">` each. In a template, a JSON-LD script takes one `{{ }}` hole with the whole value, written as JSON (safe inside the script, never HTML-escaped): `<script type="application/ld+json">{{ { '@type': 'Article', headline: title } }}</script>`. Islands (a component with a `<script>` or an `@model`) can't have one: JSON-LD is rendered on the server.

Analytics such as Google's gtag are site tags too. A script's content is written as given, and boolean attributes are `true`:

```ts
clarusjs({
  head: {
    tags: [
      ['script', { async: true, src: 'https://www.googletagmanager.com/gtag/js?id=G-XXXX' }, ''],
      ['script', {}, "window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','G-XXXX')"],
    ],
  },
})
```

Head scripts run once per full page load: with fragment navigation or client routes, later pages don't reload them. Analytics that count page views from history changes (gtag's enhanced measurement does) keep counting.

## site

**Type:** `{ url: string; name?: string; image?: string | { url: string; width?: number; height?: number; alt?: string }; lang?: string }`

The site's public address (an absolute `http(s)` URL, or the config is rejected). Every page gets a canonical link and social cards: Open Graph `og:title` (the page title, without the template), `og:description` (its description meta), `og:url`, `og:type`, `og:site_name` (`name`), `og:image` and a Twitter card (`summary_large_image` with an image). They fill in like site tags: a page's own tags win, so an article can set `og:type` or its own `og:image` in `<cl-head>` (in Markdown, frontmatter `image`). The status pages (404, 500, and others such as `403.tscl`) and a page answering with an error status get no canonical link or `og:url`, and with or without `site` they get `<meta name="robots" content="noindex">` (unless they set their own `robots` tag), so they stay out of search results and the sitemap.

`lang` {since=0.32.0} is the language of a page that has no `<html>` of its own (no document layout), as its `<html lang>`, and of a client route's shell; `'en'` if unset. A page or layout that writes `<html lang>` keeps its own.

Images are made absolute: `/og.png` is a public file under the base, `img/a.png` is relative to the page. Without `site`, a page with a relative `og:image` or `og:url` fails the build instead of shipping a card that silently breaks. Link checking also checks absolute links to the site itself.

`image` {since=0.43.0} can be an object, with what the card says about the picture: `og:image:width` and `og:image:height` (with them, Facebook shows the image on a link's first share instead of fetching it later), and `alt`, as `og:image:alt` and `twitter:image:alt`, for people who can't see it. A file in `public/` gets its width and height read from its header at build time (PNG, JPEG, WebP or GIF) when you leave them out. A full URL is left as it is: write its size if you know it. These go only with the site's image: a page that sets its own `og:image` sets its own size and alt.

```ts
clarusjs({ site: { url: 'https://example.com', image: { url: '/og.png', alt: 'The example logo on a dark background' } } })
```

## sitemap

**Type:** `boolean | { exclude?: string[]; images?: boolean; include?: string[] | (() => string[] | Promise<string[]>) }` · **Default:** `true` (with `site`)

With `site` set, `vite build` writes `sitemap.xml`: every prerendered static page, under the site URL and base. Client routes (rendered in the browser), server routes, data files and fragments aren't listed, nor is a page with `<meta name="robots" content="noindex">`, which is how a page opts out. Each page's `lastmod` is the last commit that changed its source file (`.tscl` or Markdown) or its `.load.ts`, read with one `git log` per pages folder. Not counted {since=0.45.0}: a commit listed in `.git-blame-ignore-revs` (or the file `blame.ignoreRevsFile` names), the file git blame skips for mechanical commits such as a reformat (a file such a commit adds is still dated by it), and a pure rename. A pages folder behind a symlink (a workspace package in `node_modules`) is read where it really is. A file git doesn't know uses `SOURCE_DATE_EPOCH` when it is set, and otherwise has no date: builds stay reproducible. In a shallow clone (GitHub Actions checks out one commit by default) every page would get that commit's date, so the build writes no git dates and warns: fetch the full history (`fetch-depth: 0`). A page's layout and components don't date it. A sitemap index dates each sitemap by its newest page. `sitemap: false` turns it off.

Leave pages out by path with `exclude`: `['/legal', '/tags/*', '/drafts/**']` (`*` is one path segment, `**` any depth). A page leaves itself out with `<cl-head><meta name="sitemap" content="false"></cl-head>`, or `sitemap: false` in Markdown frontmatter; the marker is removed from the built page.

A page sets its own date with `<cl-head><meta name="sitemap:lastmod" content="2026-11-01"></cl-head>`, or `lastmod: 2026-11-01` in Markdown frontmatter: it wins over the git date, for a page whose content changes without a commit to its file (it reads data, say). A full time works too (`2026-11-01T09:30:00Z`); anything else, including a day that doesn't exist (`2026-02-30`), fails the build, naming the page. This site's release notes do this: each is dated by its release's git tag, not by the template they share. The marker is removed from the built page.

Each page's images are listed with it, in [Google's image extension](https://developers.google.com/search/docs/crawling-indexing/sitemaps/image-sitemaps) (`<image:image>`), so they're found with their page: every `<img>` with a `src`, resolved to an absolute URL (images on another domain, a CDN, included). Decorative images (`alt=""`) and `data:` URLs aren't listed, and at most 1,000 per page are. `sitemap: { images: false }` leaves images out.

Server and client routes aren't built, so the build can't list their URLs. Add them with `include`, a list of paths or a function returning one (it may be async, to read them from a database while the site builds):

```ts
clarusjs({
  site: { url: 'https://example.com' },
  routes: { '/shop/*': 'server' },
  sitemap: { include: async () => (await products()).map((p) => `/shop/${p.slug}`) },
})
```

Each path starts with `/`; one the build already listed isn't repeated, and one that `exclude`, a page's own opt-out or `noindex` keeps out stays out.

A translated page lists its translations in its head, as search engines ask, and the sitemap repeats them as `<xhtml:link rel="alternate">` entries:

```tscl
<cl-head>
  <link rel="alternate" hreflang="en" href="/guide/intro">
  <link rel="alternate" hreflang="fr" href="/fr/guide/intro">
  <link rel="alternate" hreflang="x-default" href="/guide/intro">
</cl-head>
```

Each `href` becomes an absolute URL; the links stay in the page too. A `<link rel="alternate">` without `hreflang` (a feed) isn't a translation and isn't listed.

A sitemap file holds at most 50,000 URLs and 50 MB (uncompressed). Past either, the build writes `sitemap-1.xml`, `sitemap-2.xml`… and `sitemap.xml` becomes their index, so `robots.txt` and search consoles keep the one address.

## robots

**Type:** `boolean` · **Default:** `true` (with `site`)

With `site` set, `vite build` writes `robots.txt`: every crawler may index everything, and the sitemap's address. A `public/robots.txt` of your own is used instead; `robots: false` writes none.

## collapseWhitespace

**Type:** `boolean` · **Default:** `true`

At `vite build`, each run of whitespace in template text becomes one character: a newline if the run had one, otherwise a space. Browsers show a run of whitespace as one space, so pages look the same, and a formatted template's indentation stays out of the HTML. Text in `<pre>`, `<textarea>`, `<script>` and `<style>`, `verbatim` contents and `{{ }}` values are left as written, and so is a non-breaking space. Whitespace between tags is collapsed, never removed. Development renders text as written. Set `collapseWhitespace: false` if your CSS gives other elements `white-space: pre` (or `pre-wrap`, `break-spaces`), where every space shows.

## classMerge {since=0.41.0}

**Type:** `string` (a module path from the project root) · **Default:** none

A module whose default export merges the class a parent passes to a component with the class of its top-level elements, `(own, passed) => string`. With utility classes, a merger such as tailwind-merge's makes a passed `px-4` win over the component's `px-2`:

```ts
// src/class-merge.ts
import { twMerge } from 'tailwind-merge'
export default (own: string, passed: string) => twMerge(own, passed)
```

```ts
clarusjs({ classMerge: 'src/class-merge.ts' })
```

It runs when the server renders a page (and at prerender), so the merger never reaches the browser. A block an island renders again in the browser joins the classes as written. See [Merging utility classes](/guide/styles#merging-utility-classes).

## entries {since=0.46.0}

**Type:** `Record<string, string>` (a name, and a file from the project root) · **Default:** none

Other server-side programs of the app, such as a job worker or a CLI. `vite build` writes each one to `dist/server/<name>.mjs`, beside the page server (`index.mjs`), in the same build:

```ts
clarusjs({ entries: { worker: 'src/jobs/worker.ts', cli: 'src/cli/main.ts' } })
```

```sh
node dist/server/worker.mjs
```

- **Built as the page server is:** your `resolve.alias` (`@/lib/db`), your plugins, and the chunks they share with the page server.
- **Every view registered:** [`render()`](/reference/server#render), [`renderDocument()`](/reference/server#renderdocument) and [`renderText()`](/reference/server#rendertext) from `clarusjs/views` work in it, typed as in a page, so a worker renders the [emails](/guide/emails) it sends. A `.tscl` view is loaded when it is first rendered.
- **The env checked first:** the [env](#env) contracts, the app's and each plugin's, are checked before the program's own code runs, as the page server checks them when it starts. A wrong value stops it, naming the variable.
- **Its own exports stay:** a CLI's `export` is still there when something imports the built file.
- **In development, rebuild and rerun it:** `vite dev` serves pages, not entries, and the source file can't run alone (its views are registered by the build, so `render()` says none are). Keep a build rebuilding, and Node rerunning its output:

  ```sh
  vite build --watch               # rewrites dist/server/worker.mjs on each save, views included
  node --watch dist/server/worker.mjs  # in another terminal: restarts on each rewrite
  ```

- **Deploy `dist/server` whole:** an entry shares its chunks with `index.mjs`, so copy the folder, not one file. Routes, pages and `handle()` aren't run by it: it's a program of its own.
- **In its own process or in the server's:** run it with `node` beside the page server, or start it in your [own server](/guide/own-server), where one process runs both. There they share one copy of every module, the views and your database module included. A worker's loop at the top level never finishes, and a static `import` (or an awaited `import()`) waits for the module to finish: start it with an `import()` that isn't awaited, so the server goes on:

  ```ts
  // server.js (Express)
  import { createMiddleware } from 'clarusjs/node'
  // started, not awaited: its loop runs beside the server
  import('./dist/server/worker.mjs').catch((e) => { console.error(e); process.exit(1) })
  app.use(await createMiddleware('.')) // the folder with dist/
  ```

  With more than one server process, each runs its own worker: claim jobs with a lock, and give scheduled tasks one owner.
- **Not on function hosts:** Netlify, Vercel and Cloudflare run the page server as functions, which start for a request and are frozen or stopped between requests, so a worker's loop doesn't keep running there. Their adapters don't start an entry as a program of its own (the function imports only `index.mjs`). There, let the host's scheduler call an endpoint, as in [Scheduled work](/guide/scheduled-work), or deploy the worker to a host that runs a process (a VPS, a container) against the same database.
- **Names** are letters, digits, `.`, `_` and `-`, and not `index`. A name that isn't one, or a file that isn't there, fails the build (and `clarusjs check` reports it). A file in a page folder is a route there too, which is reported as a warning: keep programs in `src/jobs/` or `src/cli/`.

## compress

**Type:** `boolean` · **Default:** `false`

At `vite build`, writes `.br` and `.gz` copies next to each HTML, JavaScript, CSS, SVG, JSON and XML file in `dist/client` (with Node's own `zlib`, best compression), keeping each only when it's smaller than the original. For servers that send precompressed files as they are: nginx (`gzip_static`, `brotli_static`), Caddy (`precompressed`). Netlify, Vercel, Cloudflare and most static hosts compress on their own, so leave it off there. `vite preview` serves the copies too (brotli first, then gzip, as the browser's `Accept-Encoding` allows, with `Vary: Accept-Encoding`), so what you measure there is what such a server sends. Pages that server routes render per request are compressed by the host, by [`clarusjs serve`](/reference/cli#clarusjs-serve) (which also compresses any text without a copy {since=0.46.0}), or by a small wrapper around the handler.

## api {since=0.29.0}

**Type:** `{ bodyLimit?: number; openapi?: boolean | { path?: string; info?: { title?: string; version?: string } }; dirs?: { dir: string; prefix?: string; bodyLimit?: number }[] }`

Options for your endpoints (the `.ts` files in the page folders, and in [`api.dirs`](#apidirs)).

### api.bodyLimit

**Type:** `number` (bytes) · **Default:** `1048576` (1 MB)

The most a request body may hold, for the whole site: the dev server, `vite preview` and `clarusjs serve` answer a larger one `413` (one streamed past it, while the route is still reading it; a route that has already started its answer ends it early), and a [`defineHandler()`](/reference/server#definehandler) without its own `bodyLimit` takes it too. The [`BODY_LIMIT`](/guide/environment-variables) environment variable wins over it at run time, so a deploy can change it without a rebuild. A host's own request limit still applies (Vercel 4.5 MB, for example).

```ts
clarusjs({ api: { bodyLimit: 10 * 1024 * 1024 } }) // 10 MB
```

### api.openapi

**Default:** `false`

At `vite build`, writes the [OpenAPI 3.1 document](/reference/server#openapi-in-development) of your endpoints into `dist/client`: at `/openapi.json`, or at `path`. Its `info` comes from `package.json`'s `name` and `version` unless given. The [`defineHandler()`](/reference/server#definehandler) modules are loaded from the built server, in their own process, for their schemas; one that fails to load fails the build, naming its file, as does a `path` that would replace a page. Under a [`base`](https://vite.dev/config/shared-options#base), the document's `servers` is that base. The dev server serves the document at `/__clarusjs/openapi.json` whether this is on or not.

```ts
clarusjs({ api: { openapi: { path: '/api/openapi.json', info: { title: 'Shop API' } } } })
```

The file is public like the rest of `dist/client`: it lists every endpoint and what it takes. Leave it off for endpoints you don't want described.

### api.dirs {since=0.30.0}

**Type:** `{ dir: string; prefix?: string; bodyLimit?: number }[]` · **Default:** `[]`

Folders of endpoints only, each from the app root and mounted at its `prefix`: with `{ dir: 'src/api', prefix: '/api' }`, `src/api/items/[id].ts` answers `/api/items/42`. Their files follow the same rules as endpoints in a page folder: methods, [`defineHandler()`](/reference/server#definehandler), `+guard.ts` in a folder. A folder's `bodyLimit` is the limit of every endpoint in it that sets none of its own (`defineHandler()`'s `bodyLimit` or the file's `export const config = { bodyLimit }`), and may be above [`api.bodyLimit`](#apibodylimit). Endpoints in the page folders keep working; one route served by endpoint files in two folders stops the build, naming both. `clarusjs check`, [typed `api()`](/reference/fetch#api) and the OpenAPI document read these folders too.

```ts
clarusjs({
  api: {
    dirs: [
      { dir: 'src/api', prefix: '/api' },
      { dir: 'src/uploads', prefix: '/api/uploads', bodyLimit: 50_000_000 },
    ],
  },
})
```

## csrf {since=0.35.0}

**Type:** `{ trustedOrigins?: string[] }` · **Default:** none

Writes (`POST`, `PUT`, `PATCH`, `DELETE`) to your endpoints from another site get a 403 (see [Endpoints](/reference/server#endpoints)). `trustedOrigins` lists other origins allowed to write: exact origins, scheme, host and port (`'https://app.example.com'`). A host alone, a path or a wildcard is an error when the server starts.

```ts
clarusjs({ csrf: { trustedOrigins: ['https://app.example.com'] } })
```

An endpoint that takes writes from anywhere (a webhook) exports `csrf = false` instead.

## headers {since=0.17.0}

**Type:** `Record<string, Record<string, string>> | false`

Response headers, by path pattern: `*` matches anything (slashes too) and `:name` matches one segment.

```ts
clarusjs({
  headers: {
    '/*': { 'X-Frame-Options': 'DENY', 'Strict-Transport-Security': 'max-age=63072000; includeSubDomains' },
    '/api/*': { 'Cache-Control': 'no-store' },
  },
})
```

`vite build` writes them to `dist/client/_headers`, after any `public/_headers` of your own. Netlify and Cloudflare Pages read that file as it is, and [`clarusjs serve`](/reference/cli#clarusjs-serve) and `vite preview` apply it. Before your rules, every site gets `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` and, for Vite's hashed files under `/assets/`, `Cache-Control: public, max-age=31536000, immutable`. Page fragments and client route data (`/*index.frag.html`, `/*__data.json`) get `X-Robots-Tag: noindex` {since=0.42.0}. Patterns get the base (`/docs/*` under `base: '/docs/'`). When several patterns set the same header, their values are joined with `, `, as on those hosts. A pattern must start with `/`, and a name or value can't span lines. `headers: false` writes no `_headers`.

There's no Content-Security-Policy by default, because what it allows depends on the site. The [`csp`](#csp) option writes one.

## csp {since=0.25.0}

**Type:** `{ directives?: Record<string, string[]>; reportOnly?: boolean }`

A Content-Security-Policy for the built site, added to [`headers`](#headers)' `/*` rule. It allows `'self'` for everything, and the built pages' inline scripts and styles by their hashes, so none of them needs `'unsafe-inline'`. `style=""` attributes are allowed. Each directive in `directives` replaces that directive's default sources, and the hashes are still added to `script-src` and `style-src`. `reportOnly: true` sends it as `Content-Security-Policy-Report-Only`. A `;`, `,` or line break in a directive is an error, and so is a `Content-Security-Policy` in `headers` as well. See [Deploying](/guide/deploy#content-security-policy).

```ts
clarusjs({ csp: { directives: { 'img-src': ["'self'", 'data:', 'https://images.example'] } } })
```

## env {since=0.17.0}

**Type:** `{ server?: string[]; browser?: string[] }`

The environment variables the site needs. `vite build` fails while one is missing, naming each one; the dev server warns. `.clarusjs/env.d.ts` types them as strings on `process.env` and `import.meta.env`. Browser variables start with `VITE_` (Vite's `envPrefix`). Whether named here or not, server code reads every `.env` variable from `process.env`. See [Environment variables](/guide/environment-variables).

## 404 page

`src/pages/404.tscl` (or `404.md`) is the page for any unknown address: in development, in server mode and in `vite preview` it is served with status 404, and `vite build` writes it to `404.html`, which static hosts serve for unknown paths. It is shown at any depth (`/a/b/c`), so its relative links are resolved from the site root: `href="guide"` means `/guide` wherever the visitor is. It is never in the sitemap. Data and fragment requests still get a plain 404.

## Page sources

**Type:** `Source[]` (the `sources` option)

Pages in another format, turned into `.tscl` text and then compiled like any page. `@clarusjs/content` is one, for Markdown.

```ts
type Source = { extension: string; toTscl(code: string, file: string, context: SourceContext): string }
type SourceContext = { route: string; root: string; addDependency(file: string): void }
```

- **`extension`**: the file extension it handles, such as `'.md'`.
- **`toTscl(code, file, context)`**: returns the page as `.tscl` text. `context.route` is the page's route when the file is under `src/pages`, and `context.root` is the app root. Call `context.addDependency(file)` for another file the output depends on, so it's rebuilt when that file changes.

```ts
import markdown from '@clarusjs/content'
clarusjs({ sources: [markdown()] })
```

## Template engines {since=0.45.0}

**Type:** `Engine[]` (the `engines` option)

Views in another template language, for server code: each engine's files under `src/` are views [`render()`](/reference/server#render) renders through its module.

```ts
type Engine = { extension: string; module: string }
```

- **`extension`**: the templates' extension, such as `'.ejs'`. Not `.tscl`, nor a page source's.
- **`module`**: the file whose default export is an [`EngineRender`](/reference/server#template-engines): a path from the app root (`'./src/engines/ejs.ts'`), an absolute path (a plugin's own file) or a package's.

```ts
clarusjs({ engines: [{ extension: '.ejs', module: './src/engines/ejs.ts' }] })
```

Pages and components stay `.tscl`. `vite build` and `clarusjs check` warn of an engine with no templates under `src/`, and of a template in a page folder (a view, never a page). Recipes: [Template engines](/guide/template-engines).

## What it does

- **vite**: renders `src/pages/**/*.tscl` on each request.
- **vite**, other plugins: what a Vite plugin adds to pages with `transformIndexHtml` (the Vite DevTools dock, an inspector) is added to every full page in dev {since=0.33.0}. It is added, not applied to the page's own markup, and only in dev: built pages don't run that hook.
- **vite build**: builds the client, then the server, then prerenders every static page to `dist/client`. Server routes are left to `dist/server/index.mjs`. `dist/client` holds only the site: Vite's own manifest is removed once the build has used it.
- **`build.outDir`**: Vite's output folder, `dist` by default, holds `client/` and `server/`. Set it (`build: { outDir: 'out' }`) and the build, preview, the adapters, [`clarusjs serve`](/reference/cli#clarusjs-serve) and `clarusjs explain` use `out/client` and `out/server`: give `clarusjs serve out` the folder itself. A path here written `dist/client` means that folder.
- **vite preview**: serves the built pages at their routes, and server routes through the built handler. A malformed URL gets a 400, and no path reaches outside `dist/client`.

## Types

Types these entry points export for your own code to use, beside the ones above. Your editor shows each one's full shape.

| Type | From | What it is |
|---|---|---|
| `ApiFolder` | `clarusjs/vite` | A folder of endpoints, under `api.dirs` in the plugin's options. |
| `ApiOptions` | `clarusjs/vite` | Options for the app's endpoints, under `api` in the plugin's options. |
| `HeadTag` | `clarusjs/vite` | A head tag as data: ['meta', { name: 'theme-color', content: '#fff' }], ['script', { src }, '']. |
| `LinkLevel` | `clarusjs/vite` | How a build reports a broken link: fail (`'error'`), print a warning, or skip the check. |
| `PagesFolder` | `clarusjs/vite` | A folder of pages, under `pages` in the plugin's options. |
| `ClarusOptions` | `clarusjs/vite` | The plugin's options: when routes render, fragment navigation, link checks, head tags, the site's address, sitemap and robots, redirects, and page sources. |
