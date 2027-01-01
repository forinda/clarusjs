// The plugin's options and the types it exports.
import type { LintConfig, LintRuleDef } from '../compiler/lint.ts'
import type { LibraryOption } from './libraries.ts'
import type { EnvOption } from './env.ts'
import type { HeadOptions, SiteOptions } from '../server/head.ts'
import type { ModeTable, RoutePattern } from '../server/modes.ts'
import type { HeaderRules } from './headers.ts'
import type { CspOption } from './csp.ts'

/**
 * The Vite plugin's options: when routes render, fragment navigation, link checks, head tags, the
 * site's address, sitemap and robots, redirects, and page sources.
 * @stability stable
 * @see https://clarusjs.com/reference/vite-plugin#clarusjs
 */
export type ClarusOptions = {
  /** When each route renders: { '/account/*': 'server' }. Routes default to 'static' (prerendered at build). */
  routes?: ModeTable
  /**
   * The folders pages come from (#1620), from the app root: `[{ dir: 'src/pages' }, { dir: 'src/marketing', prefix: '/promo' }]`.
   * A `prefix` mounts a folder's routes under it. Each holds pages, layouts, guards and endpoints, as src/pages does.
   * Default: `[{ dir: 'src/pages' }]`.
   * @see https://clarusjs.com/reference/vite-plugin#pages
   */
  pages?: PagesFolder[]
  /**
   * Layouts by route (#456), outermost first, around the folder layouts (`+layout.tscl`): `{ layout: '/src/layouts/site.tscl',
   * include: ['/*'], exclude: ['/embed/*'] }` (patterns as in `routes`; include defaults to every route). A page with
   * `@layout none` gets none.
   */
  layouts?: {
    /** The layout component, from the app root: `'/src/layouts/site.tscl'` (`'./src/…'` is the same; another relative path is an error). */
    layout: string
    /** Route patterns it wraps (as in `routes`: `'/docs/*'`). Default: every route. */
    include?: RoutePattern[]
    /** Route patterns it leaves out, even when `include` matches them: `['/embed/*']`. */
    exclude?: RoutePattern[]
  }[]
  /**
   * Automatic component imports (#458): a kebab-case file under these folders is used by its name, without @import
   * (`src/components/forms/text-field.tscl` → `<forms-text-field>`, or `<text-field>` when no other has that name).
   * Defaults: `{ dirs: ['src/components', 'src/layouts'], auto: true }`. `libraries`: installed component libraries whose
   * components are used the same way (`libraries: ['@clarusjs/ui-primitives']` → `<ui-dialog>`), each described by its
   * package.json; your own components win over theirs.
   */
  components?: {
    /** Folders, from the app root, whose components are used by name without `@import`. Default: `['src/components', 'src/layouts']`. */
    dirs?: string[]
    /** `false`: no automatic imports; every component is imported with `@import`. Default: `true`. */
    auto?: boolean
    /** Installed component libraries used the same way: `['@clarusjs/ui-primitives']`, or `{ from, prefix }` for another tag prefix. */
    libraries?: LibraryOption[]
  }
  /** Fragment navigation: each static and server page also answers at <path>/index.frag.html. */
  fragments?: boolean
  /** Page sources for other file types, such as Markdown from @clarusjs/content: `sources: [markdown()]`. */
  sources?: Source[]
  /**
   * Template engines for server views (#2120): each one's files under src/ are views `render(name, data)` renders through
   * its module (`engines: [{ extension: '.ejs', module: './src/engines/ejs.ts' }]`). Server code only: pages and
   * components stay .tscl.
   * @stability stable
   */
  engines?: Engine[]
  /**
   * Build-time link checking, after every page is built. `pages`: links to pages or files that don't exist (default
   * 'error'). `anchors`: links to a #id the target page doesn't have (default 'warn'). `strict`: warnings fail too.
   * `ignore`: path prefixes another build serves, left unchecked (archived docs: `['/v1/']`), written without the base.
   * Other plugins add theirs with `api.clarusLinksIgnore()` (the docs theme's archived versions).
   */
  links?: {
    /** Links to a page or file that doesn't exist. Default: `'error'`. */
    pages?: LinkLevel
    /** Links to a `#id` the target page doesn't have. Default: `'warn'`. */
    anchors?: LinkLevel
    /** Root-relative links outside the site's `base` (fine when another site shares the origin). Default: `'warn'`. */
    outside?: LinkLevel
    /** Warnings fail the build too. Default: `false`. */
    strict?: boolean
    /** Path prefixes another build serves, left unchecked, written without the base: `['/v1/']`. */
    ignore?: string[]
    /**
     * Pages whose `#hash` is their own (a share link's state, the tab it opens), not an anchor: links to them are checked,
     * their hashes aren't. Route patterns, as in `routes`: `['/composer', '/gallery/*']`.
     * @see https://clarusjs.com/reference/vite-plugin#links
     */
    clientHash?: string[]
  }
  /**
   * Template lint levels for `clarusjs check`: `{ 'img-alt': 'off', 'accessible-name': 'error' }`. Rules warn by default.
   * @see https://clarusjs.com/guide/lint
   */
  lint?: LintConfig
  /**
   * The project's own lint rules, run by `clarusjs check` beside the built-in ones.
   * @see https://clarusjs.com/guide/lint#writing-a-rule
   */
  lintRules?: LintRuleDef[]
  /**
   * Paths that moved: `{ '/old': '/new' }` (a site path or a full URL). The build writes a page at each old path that
   * sends visitors on, and `_redirects` lines (a real 301 on Netlify and Cloudflare Pages); dev answers 301.
   * @see https://clarusjs.com/guide/routing
   */
  redirects?: Record<string, string>
  /**
   * Response headers by path pattern (`*` anything, `:name` one segment): `{ '/*': { 'X-Frame-Options': 'DENY' } }`.
   * The build writes them to `_headers` (read as is by Netlify and Cloudflare Pages; applied by `clarusjs serve` and
   * vite preview), after `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` and
   * immutable caching for hashed assets. A name set by several matching patterns gets their values joined (the build warns about a
   * Cache-Control two patterns set on a shared path, testing one sample path per pattern, so it can miss a pair). `false`: no
   * `_headers` written. `vite dev` applies them to pages, endpoints and `public/` files, without `Access-Control-*`,
   * Content-Security-Policy and Cache-Control.
   * @see https://clarusjs.com/guide/deploy#headers
   */
  headers?: HeaderRules | false
  /**
   * A Content-Security-Policy for the built site, added to `headers`' `/*` rule: `'self'` for everything, the pages'
   * inline scripts and styles allowed by their hashes, `style=""` attributes allowed. `directives` replace a default's
   * sources (`{ 'img-src': ["'self'", 'https://img.example'] }`); `reportOnly` reports violations without blocking.
   * Hashes come from the built pages: a server route's own inline script needs its hash in `directives`.
   * @see https://clarusjs.com/guide/deploy#content-security-policy
   */
  csp?: CspOption
  /**
   * The environment variables the site needs: `{ server: ['DATABASE_URL'], browser: ['VITE_API_URL'] }`. `vite build`
   * fails naming any that is missing (dev warns), and `.clarusjs/env.d.ts` types them as strings. Browser ones start
   * with Vite's prefix (VITE_). Server code reads every .env variable from process.env, whether named here or not.
   * Or an env contract's module (`'./src/env.ts'`, exporting `defineEnv()` from `clarusjs/env`): typed, parsed values,
   * checked at build, in dev and when the server starts.
   * @see https://clarusjs.com/guide/environment-variables
   */
  env?: EnvOption | string
  /**
   * Every page's <head>: `titleTemplate` ('%s · Site') wraps the document title, `tags` are added unless the page has
   * its own with the same key. Anything else: export `transformHead(head, page)` from src/head.ts.
   */
  head?: Pick<HeadOptions, 'titleTemplate' | 'tags' | 'jsonLd'>
  /**
   * Cross-site writes to endpoints are refused (403) unless their origin is the site's (the request's, or `site.url`).
   * `trustedOrigins`: other origins allowed to write, exact (`'https://app.example.com'`). An endpoint that takes
   * writes from anywhere (a webhook) exports `csrf = false`.
   * @stability stable
   * @see https://clarusjs.com/reference/vite-plugin#csrf
   */
  csrf?: { trustedOrigins?: string[] }
  /**
   * The site's public address. Every page gets a canonical URL and social cards (Open Graph, Twitter) from its title,
   * description and an image (the page's og:image, or `image`); absolute links to the site are link-checked.
   */
  site?: SiteOptions
  /**
   * With site.url, vite build writes sitemap.xml (static pages, dated from git). false: no sitemap. `exclude`: paths
   * left out ('/legal', '/tags/*' one segment, '/drafts/**' any depth). A page opts out itself with
   * <cl-head><meta name="sitemap" content="false"></cl-head> (removed from the built page) or noindex, and sets its
   * own date with <meta name="sitemap:lastmod" content="2026-11-01">. Each page's images (not alt="", not data:) are
   * listed with Google's image extension; `images: false` leaves them out. `include`: paths the build can't list (server
   * and client routes), or a function returning them (async, to read them from a database at build time).
   */
  sitemap?: boolean | {
    /** Paths left out: `'/legal'`, `'/tags/*'` (one segment), `'/drafts/**'` (any depth). */
    exclude?: string[]
    /** `false`: the pages' images aren't listed. Default: `true`. */
    images?: boolean
    /** Paths the build can't list (server and client routes), or a function returning them, async to read a database at build time. */
    include?: string[] | (() => string[] | Promise<string[]>)
  }
  /** With site.url, vite build writes robots.txt (allow all, and the sitemap), unless public/robots.txt exists. */
  robots?: boolean
  /** Collapse whitespace in template text at build. Default: `true`. */
  collapseWhitespace?: boolean
  /**
   * A module (a path from the project root) whose default export merges the class a parent passes to a component with
   * the class of its top-level elements, `(own, passed) => string`: tailwind-merge's `twMerge`, so a passed `px-4` wins
   * over the component's `px-2`. Applied when the server renders; a block an island re-renders in the browser joins them
   * as written. The merger is the app's dependency, and never reaches the browser.
   * @see https://clarusjs.com/guide/styles#merging-utility-classes
   */
  classMerge?: string
  /**
   * Other server-side programs of the app (#2153), such as a job worker or a CLI: a name for each, and its file from the
   * project root. `vite build` writes each to `dist/server/<name>.mjs`, beside the page server, built as the page server
   * is (your aliases, your plugins, their env) and with every view registered, so `render()`, `renderDocument()` and
   * `renderText()` from `clarusjs/views` work in it. Run it with `node dist/server/worker.mjs`.
   * @example
   * import clarusjs from 'clarusjs/vite'
   * clarusjs({ entries: { worker: 'src/jobs/worker.ts', cli: 'src/cli/main.ts' } })
   * @see https://clarusjs.com/reference/vite-plugin#entries
   */
  entries?: Record<string, string>
  /** At build, write .br and .gz next to dist/client's text files, for servers that serve them as is. Default false. */
  compress?: boolean
  /**
   * The app's endpoints (the .ts files under src/pages): their OpenAPI document.
   * @see https://clarusjs.com/reference/vite-plugin#api
   */
  api?: ApiOptions
}
/**
 * Options for the app's endpoints, under `api` in the plugin's options.
 * @stability stable
 * @see https://clarusjs.com/reference/vite-plugin#api
 */
export type ApiOptions = {
  /**
   * The most a request body may hold, in bytes, for every endpoint and page: the server refuses more with 413, and a
   * defineHandler() without its own `bodyLimit` takes it too. `BODY_LIMIT` (environment) wins over it at run time.
   * Default 1 MB. A host's own request limit still applies.
   * @see https://clarusjs.com/reference/vite-plugin#apibodylimit
   */
  bodyLimit?: number
  /**
   * At build, write the OpenAPI 3.1 document of the app's endpoints into dist/client: at `/openapi.json`, or at `path`.
   * Its `info` comes from package.json's name and version unless given. The defineHandler() modules are loaded from the
   * built server for their schemas: one that fails to load fails the build. Default false (the dev server always
   * serves it at `/__clarusjs/openapi.json`).
   * @see https://clarusjs.com/reference/vite-plugin#api
   */
  openapi?: boolean | { path?: string; info?: { title?: string; version?: string } }
  /**
   * Folders of endpoints only (#1620), each mounted at its `prefix`: `[{ dir: 'src/api', prefix: '/api' }]`. The same
   * rules as endpoints under the pages folders (methods, defineHandler(), +guard.ts); a folder's `bodyLimit` is the limit
   * of every endpoint in it that sets none of its own. A route that is an endpoint in two folders is an error.
   * @see https://clarusjs.com/reference/vite-plugin#apidirs
   */
  dirs?: ApiFolder[]
}
/**
 * A folder of pages, under `pages` in the plugin's options.
 * @stability stable
 * @see https://clarusjs.com/reference/vite-plugin#pages
 */
export type PagesFolder = {
  /** The folder, from the app root: `'src/pages'`. */
  dir: string
  /** The path its routes are mounted under: `'/promo'`. Default: none (the site's root). */
  prefix?: string
}
/**
 * A folder of endpoints, under `api.dirs` in the plugin's options.
 * @stability stable
 * @see https://clarusjs.com/reference/vite-plugin#apidirs
 */
export type ApiFolder = PagesFolder & {
  /** The body limit of every endpoint in it that sets none of its own, in bytes; above `api.bodyLimit` if need be. */
  bodyLimit?: number
}
/**
 * How a build reports a broken link: fail (`'error'`), print a warning, or skip the check.
 * @stability stable
 * @see https://clarusjs.com/reference/vite-plugin#links
 */
export type LinkLevel = 'error' | 'warn' | 'off'

/**
 * A page source: files with another extension (such as Markdown) turned into .tscl text, then compiled like any
 * page. `route` is the page's route when the file is under src/pages.
 * @stability stable
 * @see https://clarusjs.com/reference/vite-plugin#page-sources
 */
export type Source = { extension: string; toTscl(code: string, file: string, context: SourceContext): string }
/** @stability stable @see https://clarusjs.com/reference/vite-plugin#page-sources
 * `root`: the app root. `addDependency(file)`: another file the output depends on (rebuilt when it changes in dev). */
export type SourceContext = { route: string; root: string; addDependency(file: string): void }

/**
 * A template engine (#2120): files with `extension` under src/ are views rendered by `module`'s default export (an
 * `EngineRender` from clarusjs/views), in the built server. `module` is a path from the app root (`./src/engines/ejs.ts`),
 * an absolute path (a plugin's own file) or a package's.
 * @stability stable
 * @see https://clarusjs.com/reference/server#template-engines
 */
export type Engine = { extension: string; module: string }
