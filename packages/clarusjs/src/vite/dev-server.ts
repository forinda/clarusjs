// The dev server: pages through the server entry (with Vite's client on every page, so any edit reaches it),
// redirects, and pages compiled again when a component or a +layout.tscl is added or removed.
import { dirname, relative, resolve, sep } from 'node:path'
import { isRunnableDevEnvironment, normalizePath, type ViteDevServer } from 'vite'
import { basePath } from '../server/head.ts'
import { routeFromFile } from '../server/handler.ts'
import { baseClashes, checkPublicGuards, publicFiles } from './base-clash.ts'
import type { Files } from './graph.ts'
import { bodyLimit, refused, sendResponse, toRequest } from './node.ts'
import type { ClarusOptions } from './options.ts'
import { redirectFor } from './redirects.ts'
import { ENTRY } from './shared.ts'

/** The plugin's configureServer. */
export function configureDev(server: ViteDevServer, files: Files, options: Pick<ClarusOptions, 'redirects'>, isComponent: (file: string) => boolean): () => void {
  const limit = bodyLimit()
  // Paths that start with the base itself, as the build reports them, from the start: page routes (as patterns,
  // dynamic ones too), public files and redirects.
  const devRoutes = files.pages(server.config.root).map((f) => routeFromFile(`/${relative(server.config.root, f).split(sep).join('/')}`))
  checkPublicGuards(server.config.root, server.config.publicDir)
  for (const clash of baseClashes(server.config.base, devRoutes, publicFiles(server.config.publicDir), Object.keys(options.redirects ?? {}))) {
    server.config.logger.warn(`clarusjs: ${clash}: links to it can't be told from links under the base; rename it or the base`)
  }
  // Compiles the components `which` picks again, in every environment, and the server entry (its stylesheet links and
  // component loaders follow the components pages use); then reloads the page.
  const recompile = (which: (file: string) => boolean) => {
    const entry = '\0' + ENTRY
    for (const env of Object.values(server.environments)) {
      for (const [file, mods] of env.moduleGraph.fileToModulesMap) if (isComponent(file) && which(file)) for (const mod of mods) env.moduleGraph.invalidateModule(mod)
      const own = env.moduleGraph.getModuleById(entry)
      if (own) env.moduleGraph.invalidateModule(own)
      if (!isRunnableDevEnvironment(env)) continue
      const evaluated = env.runner.evaluatedModules
      for (const [file, mods] of evaluated.fileToModulesMap) if (isComponent(file) && which(file)) for (const mod of mods) evaluated.invalidateModule(mod)
      const ran = evaluated.getModuleById(entry)
      if (ran) evaluated.invalidateModule(ran)
    }
    server.environments.client.hot.send({ type: 'full-reload' })
  }
  const pagesDir = normalizePath(resolve(server.config.root, 'src/pages')) + '/'
  // A component file added or removed. A change to one is an ordinary module update.
  const addedOrRemoved = (file: string) => {
    const path = normalizePath(file)
    if (!isComponent(path)) return
    // A +layout.tscl (#472): the pages under its folder were compiled without it (or with it).
    const folder = dirname(path) + '/'
    if (/\/\+layout\.tscl$/.test(path) && folder.startsWith(pagesDir)) return recompile((f) => normalizePath(f).startsWith(folder))
    // Any other (#1133): any page or component may use its tag (an automatic name now, or none any more) or @import
    // it (which failed while it didn't exist).
    recompile(() => true)
  }
  server.watcher.on('add', addedOrRemoved)
  server.watcher.on('unlink', addedOrRemoved)
  return () => {
    server.middlewares.use(async (req, res, next) => {
      try {
        const env = server.environments.ssr
        if (!isRunnableDevEnvironment(env)) return next()
        if (options.redirects) {
          const prefix = basePath(server.config.base).replace(/\/$/, '')
          const pathname = new URL(req.url ?? '/', 'http://x').pathname
          const to = redirectFor(options.redirects, pathname.startsWith(prefix + '/') ? pathname.slice(prefix.length) : pathname, prefix)
          if (to !== undefined) return void res.writeHead(301, { location: to }).end()
        }
        const app = await env.runner.import<{ default: { fetch(r: Request): Promise<Response> } }>(ENTRY)
        const no = refused(req, limit)
        if (no) return void res.writeHead(no).end()
        let response = await app.default.fetch(toRequest(req, undefined, limit, res))
        const html = response.headers.get('content-type')?.startsWith('text/html')
        // The 404 page (HTML) is the answer; a plain 404 falls through to Vite.
        if (response.status === 404 && !html) return next()
        // Every page loads Vite's client in dev, islands or not: a page that ships no JavaScript would otherwise
        // never hear a change (a <style> edit, a layout edit) and keep showing the old one until a manual reload.
        if (html && req.method !== 'HEAD') {
          // Read a copy: a response that isn't changed (a fragment, a bodyless 304) is sent as it came.
          const text = await response.clone().text()
          // An existing client is a <script> loading it, not the URL written anywhere (a code sample).
          const has = /<script\b[^>]*\ssrc=["'][^"']*\/@vite\/client["']/i.test(text)
          if (!has && /<\/head>/i.test(text)) {
            const client = `<script type="module" src="${server.config.base}@vite/client"></script>`
            const headers = new Headers(response.headers)
            headers.delete('content-length')
            response = new Response(text.replace(/<\/head>/i, `${client}</head>`), { status: response.status, statusText: response.statusText, headers })
          }
        }
        await sendResponse(res, response)
      } catch (err) {
        next(err)
      }
    })
  }
}
