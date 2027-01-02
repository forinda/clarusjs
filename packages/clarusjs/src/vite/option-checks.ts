// #1819: an option that has no effect where it's written is reported, from vite build (and dev) and clarusjs check, on
// the file it's written in: an error when it can only be a mistake, a warning otherwise.
//   - routes: a pattern no page or endpoint matches (warning)
//   - headers: a pattern no route, public/ file or built asset matches (warning: it may be meant for a file to come)
//   - a +guard.ts that exports no `guard` (error: every request under it answers 500), a +around.ts no `around`
//   - a .load.ts that exports `loader` (or another load… name) and no `load` (error: the page gets no data)
//   - engines (#2120): one with no templates, a template in a page folder (warnings)
// A new option comes with a test for the place where it doesn't apply (AGENTS.md).

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { exportedNames } from '../check/endpoint-exports.ts'
import { isPageFile, routeFromFile } from '../server/handler.ts'
import { routeMatches, type ModeTable } from '../server/modes.ts'
import type { Folder } from '../server/folders.ts'

export type OptionProblem = { file: string; severity: 'error' | 'warning'; message: string }

const walk = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'node_modules' || e.name.startsWith('.') ? [] : walk(resolve(dir, e.name))) : [resolve(dir, e.name)])) : [])
const posix = (root: string, file: string) => relative(root, file).split(sep).join('/')

/**
 * Every route of the app, as their files name them ('/blog/[slug]'): its pages (any source's, Markdown too) and its
 * endpoints, both as paths from the root ('src/pages/blog/[slug].md').
 */
export const appRoutes = (pages: string[], endpoints: string[], folders: Folder[]): string[] =>
  [...new Set([...pages, ...endpoints].filter((f) => isPageFile(`/${f}`)).map((f) => routeFromFile(`/${f}`, folders)))]

/** A URL pattern ('/blog/hello', '/blog/*') against a route ('/blog/[slug]'): whether some URL of the route matches it. */
function urlMeets(pattern: string, route: string): boolean {
  const folder = pattern.endsWith('/*')
  const want = (folder ? pattern.slice(0, -2) : pattern).split('/').filter(Boolean)
  const have = route.split('/').filter(Boolean)
  for (let i = 0; i < want.length; i++) {
    const seg = have[i]
    if (seg === undefined) return false
    if (/^\[\[?\.\.\./.test(seg)) return true // a catch-all takes the rest
    if (!/^\[.+\]$/.test(seg) && seg !== want[i]) return false
  }
  return folder || have.length === want.length || (have.length === want.length + 1 && /^\[\[/.test(have[want.length]!))
}

/** `routes` and `headers` patterns that nothing matches: warnings on the config file. */
export function optionWarnings(o: { file: string; routes?: ModeTable; headers?: Record<string, unknown> | false; routeList: string[]; publicFiles?: string[]; assetsDir?: string; siteUrl?: string }): OptionProblem[] {
  const out: OptionProblem[] = []
  // #1958: site.url is the site's origin; a path in it is left out of every URL made from it (canonical, sitemap)
  let sitePath = '/'
  try { sitePath = o.siteUrl ? new URL(o.siteUrl).pathname : '/' } catch {}
  if (sitePath.replace(/\/+$/, '')) out.push({ file: o.file, severity: 'warning', message: `site.url: its path ('${sitePath}') is left out of the URLs made from it: give site.url as the origin ('${new URL(o.siteUrl!).origin}') and the path as Vite's base ('${sitePath.replace(/\/?$/, '/')}')` })
  if (!o.routeList.length) return out
  for (const pattern of Object.keys(o.routes ?? {})) {
    if (!o.routeList.some((r) => routeMatches(r, pattern))) out.push({ file: o.file, severity: 'warning', message: `routes: '${pattern}' matches no page or endpoint (patterns are routes as their files name them: '/blog/*', '/account/[id]')` })
  }
  const assets = `/${(o.assetsDir ?? 'assets').replace(/^\/|\/$/g, '')}/`
  for (const pattern of Object.keys(o.headers || {})) {
    const folder = pattern.endsWith('/*') ? pattern.slice(0, -1) : undefined
    const met = pattern === '/*' || o.routeList.some((r) => urlMeets(pattern, r))
      || (o.publicFiles ?? []).some((f) => (folder ? f.startsWith(folder) : f === pattern))
      || (folder ? folder.startsWith(assets) || assets.startsWith(folder) : pattern.startsWith(assets))
    if (!met) out.push({ file: o.file, severity: 'warning', message: `headers: '${pattern}' matches no page, endpoint or public/ file` })
  }
  return out
}

/**
 * #1924: an endpoint a page answers for, which it never is (pages win a shared path, through a [param] or a catch-all
 * too): a warning on the endpoint. A URL of the endpoint's route (each [param] filled) is tried on each page's.
 */
export function sharedPathWarnings(pages: string[], endpoints: string[], folders: Folder[]): OptionProblem[] {
  const routes = pages.filter((f) => isPageFile(`/${f}`)).map((f) => [f, routeFromFile(`/${f}`, folders)] as const)
  const out: OptionProblem[] = []
  for (const file of endpoints) {
    if (!isPageFile(`/${file}`)) continue
    const route = routeFromFile(`/${file}`, folders)
    const url = route.split('/').map((s) => (/^\[\[\.\.\./.test(s) ? '' : /^\[.+\]$/.test(s) ? 'x' : s)).join('/').replace(/\/+$/, '') || '/'
    const page = routes.find(([, r]) => urlMeets(url, r))
    if (page) out.push({ file, severity: 'warning', message: `its path ${route} is also ${page[0]}'s, and a page answers first: this endpoint is never reached (move one of them; a page takes a form's POST in its .load.ts)` })
  }
  return out
}

/** The public/ folder's files, as the URL paths they're served at ('/robots.txt'). */
export const publicPaths = (dir: string): string[] => walk(dir).map((f) => `/${posix(dir, f)}`)

/** +guard.ts, +around.ts and .load.ts files whose exports nothing reads: errors on each file. */
export function exportProblems(root: string, folders: Folder[]): OptionProblem[] {
  const out: OptionProblem[] = []
  const files = [...new Set([...walk(resolve(root, 'src')), ...folders.flatMap((f) => walk(resolve(root, f.dir)))])]
  for (const path of files) {
    const file = posix(root, path)
    const hook = /(^|\/)\+(guard|around)\.(ts|js|mts|mjs)$/.exec(file)?.[2]
    const guard = !!hook
    if (!guard && !file.endsWith('.load.ts')) continue
    const names = exportedNames(readFileSync(path, 'utf8'))
    if (!names) continue // doesn't parse, or export *: what it exports is unknown here
    if (hook && !names.includes(hook)) {
      const near = names.find((n) => n.toLowerCase().startsWith(hook))
      const shape = hook === 'guard' ? 'export const guard = (context) => …' : 'export const around = (context, next) => …'
      out.push({ file, severity: 'error', message: `${near ? `exports ${near}, not ${hook}` : `exports no ${hook}`}: every request under it would answer 500 (${shape})` })
    }
    if (!guard && !names.includes('load')) {
      const near = names.find((n) => /^load/i.test(n))
      if (near) out.push({ file, severity: 'error', message: `exports ${near}, which nothing reads: the page's data comes from load (export const load = (context) => …)` })
    }
  }
  return out
}

/**
 * #1820: layouts go by folder, guards by URL. A page folder with pages but no root +layout.tscl, beside one that has
 * it, loses that layout (a site split into folders drops its header): a warning on the folder, unless a config layout
 * wraps each of its pages (matched as the layouts option matches them). A page is a file of the registered extensions.
 */
export function folderLayoutWarnings(root: string, folders: Folder[], layouts: { layout: string; include?: string[]; exclude?: string[] }[], extensions: string[] = ['.tscl']): OptionProblem[] {
  const pages = folders.filter((f) => !f.api)
  const hasLayout = (f: Folder) => existsSync(resolve(root, f.dir, '+layout.tscl'))
  const withLayout = pages.find(hasLayout)
  if (!withLayout) return []
  const wrapped = (route: string) => layouts.some((l) => (l.include ?? ['/*']).some((p) => routeMatches(route, p)) && !(l.exclude ?? []).some((p) => routeMatches(route, p)))
  const bare = (f: Folder) => walk(resolve(root, f.dir))
    .map((p) => `/${posix(root, p)}`)
    .some((file) => isPageFile(file) && extensions.some((e) => file.endsWith(e)) && !wrapped(routeFromFile(file, folders)))
  return pages
    .filter((f) => !hasLayout(f) && bare(f))
    .map((f) => ({ file: f.dir, severity: 'warning' as const, message: `${f.dir} has no +layout.tscl, unlike ${withLayout.dir}: its pages aren't wrapped by ${withLayout.dir}/+layout.tscl (layouts go by folder, guards by URL). Add ${f.dir}/+layout.tscl, or wrap every page with the layouts option: layouts: [{ layout: '/src/layouts/site.tscl' }]` }))
}

/** #2028: components.dirs are read under src/ only (the build and check scan src/): a folder elsewhere names nothing. */
export function componentDirWarnings(file: string, dirs: string[] | undefined): OptionProblem[] {
  return (dirs ?? []).filter((d) => !/^(\.\/)?src(\/|$)/.test(d.replace(/\\/g, '/'))).map((d) => ({ file, severity: 'warning' as const, message: `components.dirs: '${d}' is outside src/, where components are found: it names no component (move the folder under src/)` }))
}

/**
 * #2120: template engines. One with no templates under src/ renders nothing; a template in a page folder is a view
 * (render() takes it) but never a page, which its place suggests.
 */
export function engineWarnings(root: string, file: string, extensions: string[], pageDirs: string[]): OptionProblem[] {
  const templates = walk(resolve(root, 'src')).map((f) => posix(root, f))
  const out: OptionProblem[] = []
  for (const ext of extensions) {
    if (!templates.some((t) => t.endsWith(ext))) out.push({ file, severity: 'warning', message: `engines: no ${ext} templates under src/, so nothing renders through that engine` })
  }
  for (const t of templates) {
    if (!extensions.some((ext) => t.endsWith(ext)) || !pageDirs.some((d) => t.startsWith(d.replace(/^\.\//, '').replace(/\/?$/, '/')))) continue
    out.push({ file: t, severity: 'warning', message: `a template isn't a page: render('${t.replace(/^src\//, '').replace(/\.[^./]+$/, '')}') renders it, but no route does (keep templates out of the page folders, in src/emails, …)` })
  }
  // #2229: two views of one name (a .tscl and a template, or two engines'), found from the file list, before anything
  // is built: registerViews() would refuse them only when the built server loads. Two .tscl views stay allowed, as there.
  const named = new Map<string, string>()
  const views = templates.filter((t) => t.endsWith('.tscl') || extensions.some((ext) => t.endsWith(ext))).sort((a, b) => Number(!a.endsWith('.tscl')) - Number(!b.endsWith('.tscl')))
  for (const t of views) {
    const name = t.replace(/^src\//, '').replace(/\.[^./]+$/, '')
    const prev = named.get(name)
    if (prev && !(prev.endsWith('.tscl') && t.endsWith('.tscl'))) out.push({ file: t, severity: 'error', message: `two views are named "${name}": ${prev} and ${t}. Rename one` })
    else named.set(name, t)
  }
  return out
}

/** #2153: why an entries option's name can't be one, or undefined. A name is its file in dist/server. @internal */
export function entryNameProblem(name: string): string | undefined {
  if (/^[A-Za-z0-9][\w.-]*$/.test(name) && name.toLowerCase() !== 'index' && !name.endsWith('.')) return undefined
  return `entries: ${JSON.stringify(name)} isn't a name for dist/server/<name>.mjs: letters, digits, '.', '_' and '-', and not index (the page server)`
}

/** #2153 review: two names of one file on a disk that ignores case (the bundler renames one, Worker2.mjs). @internal */
export function entryCaseProblem(names: string[]): string | undefined {
  const seen = new Map<string, string>()
  for (const name of names) {
    const other = seen.get(name.toLowerCase())
    if (other !== undefined) return `entries: ${JSON.stringify(name)} and ${JSON.stringify(other)} differ only in case: on a disk that ignores case they are one file`
    seen.set(name.toLowerCase(), name)
  }
  return undefined
}

/** #2153: an entries option's file problem: not given, not there, or not a file. @internal */
export function entryFileProblem(root: string, name: string, path: unknown): string | undefined {
  // clarusjs check gets it resolved from Vite's root: shown from the project's, as written
  const shown = typeof path !== 'string' ? String(path) : isAbsolute(path) ? posix(root, path) : path
  if (typeof path !== 'string' || !path || !existsSync(resolve(root, path))) return `entries: ${name}'s file ${shown} doesn't exist (a path from the project root)`
  if (!statSync(resolve(root, path)).isFile()) return `entries: ${name}'s file ${shown} isn't a file (a path from the project root)`
  return undefined
}

/**
 * #2153: the entries option. A bad name or a file that isn't there fails the build; a file in a page folder is a route
 * there too (its code runs when the route is asked), which an entry never means.
 */
export function entryProblems(root: string, file: string, entries: Record<string, string> | undefined, dirs: string[]): OptionProblem[] {
  const out: OptionProblem[] = []
  const clash = entryCaseProblem(Object.keys(entries ?? {}))
  if (clash) out.push({ file, severity: 'error', message: clash })
  for (const [name, path] of Object.entries(entries ?? {})) {
    const bad = entryNameProblem(name) ?? entryFileProblem(root, name, path)
    if (bad) { out.push({ file, severity: 'error', message: bad }); continue }
    const at = posix(root, resolve(root, path))
    const dir = dirs.map((d) => d.replace(/^\.\//, '').replace(/\/?$/, '/')).find((d) => at.startsWith(d))
    if (dir) out.push({ file, severity: 'warning', message: `entries: ${name}'s file ${at} is in a page folder (${dir}), so it's a route too, whose code runs when it's asked: keep it out of the page folders (src/jobs/, src/cli/)` })
  }
  return out
}
