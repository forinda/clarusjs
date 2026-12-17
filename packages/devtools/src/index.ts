// @clarusjs/devtools (#1647): a Vite plugin for `vite dev` only. It reads the clarusjs plugin's `api.devtools`, answers
// the panel's requests over Vite's HMR channel, and has the dev server add its client to each page. Nothing of it
// reaches a build (docs/architecture.md, Devtools).
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { LOGO_SVG } from './logo.ts'

/** What it reads from the clarusjs plugin: `api.devtools` (clarusjs/src/vite/devtools.ts). */
type Host = { client?: string } & Record<string, unknown>

// The requests it answers: read-only, each one of api.devtools's functions, and shipped (its own). Nothing else is
// called, whatever the message names (rule 2).
const METHODS = new Set(['routes', 'match', 'components', 'suggest', 'why', 'diagnostics', 'traces', 'endpoints'])
const CLIENT = 'virtual:clarusjs-devtools'
// The client's config: whether the Vite DevTools hub shows the panel (then the page adds no button of its own).
const CONFIG = 'virtual:clarusjs-devtools/config'
// The client as source while developing (exports point at src/), as built JavaScript once published.
const clientFile = fileURLToPath(new URL(import.meta.url.endsWith('.ts') ? './client.ts' : './client.js', import.meta.url))
const clientDir = dirname(clientFile)
// The panel (#1653), a clarusjs app built into the package (pnpm build:panel): dist/panel beside src/ and dist/ alike.
const PANEL = fileURLToPath(new URL('../dist/panel/', import.meta.url))
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' }

/** The part of the Vite DevTools hub's context (`@vitejs/devtools-kit`) this plugin uses: it registers a dock entry. */
type HubContext = { docks: { register(entry: { id: string; title: string; icon: string; type: 'iframe'; url: string; category: string; when: string }): unknown } }

/**
 * Devtools for a clarusjs app while `vite dev` runs; put it after `clarusjs()` in the Vite plugins. With Vite DevTools
 * (`@vitejs/devtools`) in the app, they are an entry in its dock instead of a button of their own.
 */
export function clarusjsDevtools(options: { /** @internal tests: the built panel's folder */ panelDir?: string } = {}): Plugin & { devtools: { setup(ctx: HubContext): void } } {
  const panel = resolve(options.panelDir ?? PANEL)
  let host: Host | undefined
  let manifest = ''
  // Set when the Vite DevTools hub calls devtools.setup (it does so as the dev server starts, before any page).
  let hub = false
  // Each island's gzip size on a page, from the last build's manifest (#1652); null without a build.
  const shipped = (path: unknown) => {
    if (typeof path !== 'string' || !existsSync(manifest)) return null
    const route = (JSON.parse(readFileSync(manifest, 'utf8')) as { routes?: Record<string, { islands?: { component: string; gzip: number }[] }> }).routes?.[path.length > 1 ? path.replace(/\/+$/, '') : path]
    return route ? Object.fromEntries((route.islands ?? []).map((i) => [i.component, i.gzip])) : null
  }
  return {
    name: 'clarusjs-devtools',
    apply: 'serve',
    // Read only by the Vite DevTools hub: without it, nothing calls this. The entry shows in the dock embedded in the
    // page only: in the hub's own tab the panel would have no page to look at.
    devtools: {
      setup(ctx: HubContext) {
        ctx.docks.register({ id: 'clarusjs', title: 'clarusjs', icon: `data:image/svg+xml,${encodeURIComponent(LOGO_SVG)}`, type: 'iframe', url: '/__clarusjs/devtools/', category: 'framework', when: 'clientType == embedded' })
        hub = true
      },
    },
    configResolved(config) {
      manifest = resolve(config.root, config.build.outDir, 'clarusjs-manifest.json')
      host = (config.plugins.find((p) => p.name === 'clarusjs')?.api as { devtools?: Host } | undefined)?.devtools
      if (!host) throw new Error('clarusjsDevtools() needs clarusjs() in the Vite plugins')
      host.client = `@id/${CLIENT}`
    },
    resolveId(id) {
      if (id === CLIENT) return clientFile
      if (id === CONFIG) return `\0${CONFIG}`
    },
    // Read here, not by Vite: its loader serves only files under server.fs.allow, and the package may be linked from
    // outside the app (a workspace). Only the client's own folder.
    load(id) {
      if (id === `\0${CONFIG}`) return `export const hub = ${hub}\n`
      const file = id.split('?')[0]!
      if (file.startsWith(clientDir + sep) && existsSync(file)) return readFileSync(file, 'utf8')
    },
    configureServer(server) {
      // The panel's files, only from its folder. Before Vite's own middlewares, so an app's base doesn't move it.
      server.middlewares.use('/__clarusjs/devtools', (req, res, next) => {
        let path: string
        try { path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname) } catch { return next() }
        if (!existsSync(panel)) {
          res.statusCode = 503
          res.setHeader('content-type', 'text/plain; charset=utf-8')
          return res.end('The clarusjs devtools panel is not built: run pnpm --filter @clarusjs/devtools build:panel')
        }
        const file = resolve(panel, `.${path.endsWith('/') ? `${path}index.html` : path}`)
        if (!file.startsWith(panel + sep) || !existsSync(file) || !statSync(file).isFile()) {
          res.statusCode = 404
          return res.end()
        }
        res.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream')
        res.end(readFileSync(file))
      })
      server.environments.client.hot.on('clarusjs:devtools', async (data: { id: number; method: string; args?: unknown[] }, client) => {
        const { id, method, args = [] } = data ?? {}
        const fn = method === 'shipped' ? shipped : METHODS.has(method) ? host?.[method] : undefined
        if (typeof fn !== 'function') return client.send('clarusjs:devtools:reply', { id, error: `clarusjs devtools: no method ${method}` })
        try {
          client.send('clarusjs:devtools:reply', { id, result: await fn(...args) })
        } catch (err) {
          client.send('clarusjs:devtools:reply', { id, error: (err as Error).message })
        }
      })
    },
  }
}
