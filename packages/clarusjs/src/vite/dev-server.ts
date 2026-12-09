// The dev server: pages through the server entry (with Vite's client on every page, so any edit reaches it),
// redirects, and pages compiled again when a +layout.tscl is added or removed.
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
export function configureDev(server: ViteDevServer, files: Files, options: Pick<ClarusOptions, 'redirects'>): () => void {
  const limit = bodyLimit()
  // Paths that start with the base itself, as the build reports them, from the start: page routes (as patterns,
  // dynamic ones too), public files and redirects.
  const devRoutes = files.pages(server.config.root).map((f) => routeFromFile(`/${relative(server.config.root, f).split(sep).join('/')}`))
  checkPublicGuards(server.config.root, server.config.publicDir)
  for (const clash of baseClashes(server.config.base, devRoutes, publicFiles(server.config.publicDir), Object.keys(options.redirects ?? {}))) {
    server.config.logger.warn(`clarusjs: ${clash}: links to it can't be told from links under the base; rename it or the base`)
  }
  // A +layout.tscl added or removed (#472): the pages under its folder compiled without it (or with it); compile
  // them again, and reload. A change to one is an ordinary module update.
  const relayout = (file: string) => {
    const folder = dirname(normalizePath(file))
    if (!/\/\+layout\.tscl$/.test(normalizePath(file)) || !(folder + '/').startsWith(normalizePath(resolve(server.config.root, 'src/pages')) + '/')) return
    const pages = files.pages(server.config.root).filter((p) => normalizePath(p).startsWith(folder + '/'))
    for (const env of Object.values(server.environments)) {
      for (const page of pages) {
        for (const mod of env.moduleGraph.getModulesByFile(normalizePath(page)) ?? []) env.moduleGraph.invalidateModule(mod)
        if (isRunnableDevEnvironment(env)) for (const mod of env.runner.evaluatedModules.getModulesByFile(normalizePath(page)) ?? []) env.runner.evaluatedModules.invalidateModule(mod)
      }
    }
    server.environments.client.hot.send({ type: 'full-reload' })
  }
  server.watcher.on('add', relayout)
  server.watcher.on('unlink', relayout)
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
