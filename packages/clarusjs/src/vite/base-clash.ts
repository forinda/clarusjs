import { readdirSync } from 'node:fs'
import { join, sep } from 'node:path'
import { basePath } from '../server/head.ts'
import { isPageFile, routeFromFile, routeRegex, segmentParam } from '../server/handler.ts'
import { folderOf, PAGES, TEST_FILE, type Folder } from '../server/folders.ts'

/**
 * Paths that start with the base itself (base `/about/`: the route `/about`, the public file `/about/logo.png`): their
 * links can't be told from links under the base, so one of them is rewritten or left wrong (#659). A route whose first
 * segments are parameters (`/[lang]/guide`, base `/en/`) does for the values that equal the base's segments.
 * Routes may be concrete (`/about/team`) or patterns; a CDN base (a full URL) has no path, so nothing clashes.
 */
export function baseClashes(base: string, routes: readonly string[], publicFiles: readonly string[], redirects: readonly string[] = []): string[] {
  const prefix = basePath(base).replace(/\/$/, '')
  if (!prefix) return []
  const baseSegments = prefix.split('/').slice(1)
  const under = (path: string) => path === prefix || path.startsWith(prefix + '/')
  const out: string[] = []
  for (const route of routes) {
    if (under(route)) { out.push(`route ${route} starts with the base ${base}`); continue }
    // Segment by segment against the base: a literal must equal its base segment, a [param] takes it as its value, a
    // [...rest] or [[...rest]] takes all the rest
    const segments = route.split('/').slice(1)
    const when: string[] = []
    let clashes = true
    for (let i = 0; i < baseSegments.length; i++) {
      const seg = segments[i]
      // the router's grammar: a bracketed literal (v[2], [a-b]) is text
      const param = seg === undefined ? undefined : segmentParam(seg)
      if (param?.rest) { when.push(`${param.key} starts with "${baseSegments.slice(i).join('/')}"`); break }
      if (param) when.push(`${param.key} is "${baseSegments[i]}"`)
      else if (seg !== baseSegments[i]) { clashes = false; break }
    }
    if (clashes && when.length) out.push(`route ${route} starts with the base ${base} when ${when.join(' and ')}`)
  }
  for (const file of publicFiles) if (under(file)) out.push(`public file ${file} starts with the base ${base}`)
  for (const from of redirects) if (under(from)) out.push(`redirect from ${from} starts with the base ${base}`)
  return out
}

/** The files in Vite's public folder, as the root-relative paths they're served at. */
export function publicFiles(dir: string | false): string[] {
  if (!dir) return []
  try {
    return readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => `/${`${e.parentPath}${sep}${e.name}`.slice(dir.length + 1).split(sep).join('/')}`)
  } catch {
    return [] // no public folder
  }
}

/**
 * Public files under a folder a +guard protects, with the guard ("/members/a.pdf (members/+guard.ts)"): public/ is
 * served before any route, so no guard runs for them. The site-wide src/pages/+guard isn't counted.
 */
export function publicUnderGuards(files: readonly string[], guards: readonly string[], folders: Folder[] = PAGES, routes: readonly string[] = []): string[] {
  const GROUP = /\/\([^/()]+\)(?=\/|$)/g
  // Each guard's URL folder: its route folder's prefix and its folder in there (#1620), route groups left out (#847·3).
  const at = guards.flatMap((g) => {
    const found = folderOf(g, folders)
    if (!found) return []
    const dir = found.rest.includes('/') ? `/${found.rest.slice(0, found.rest.lastIndexOf('/'))}` : ''
    const base = found.prefix + dir.replace(GROUP, '')
    const covers: ((file: string) => boolean)[] = base ? [(file) => file === base || file.startsWith(`${base}/`)] : []
    // In a group, the folder's URL isn't all it guards: each route under it, and the URL folders between (#847·3).
    if (/\/\([^/()]+\)(?=\/|$)/.test(dir)) for (const r of routes) {
      if (!r.startsWith(`${found.dir}${dir}/`) || !isPageFile(r)) continue
      const route = routeFromFile(`/${r}`, folders)
      // The route's own URL and what is served under it: its __data.json, its index.frag.html (#1791 review).
      const re = routeRegex(route)
      covers.push((file) => file.split('/').some((_, i, segs) => i > 0 && re.test(segs.slice(0, i + 1).join('/'))))
      const segs = route.split('/').filter(Boolean)
      for (let n = base.split('/').filter(Boolean).length + 1; n < segs.length; n++) {
        if (segs.slice(0, n).some((s) => segmentParam(s))) break
        const up = `/${segs.slice(0, n).join('/')}`
        covers.push((file) => file === up || file.startsWith(`${up}/`))
      }
    }
    return covers.length ? [{ covers, name: found.rest }] : []
  })
  return files.flatMap((file) => at.filter((g) => g.covers.some((c) => c(file))).map((g) => `${file} (${g.name})`))
}

/**
 * The endpoints in the route folders, as root-relative paths: .ts files, as the server entry finds them (not .load.ts,
 * .d.ts or + files). Pages come from the plugin, which knows the page extensions (#1791 review: not any file there).
 */
function endpointsIn(root: string, folders: Folder[]): string[] {
  return folders.flatMap((folder) => {
    try {
      return readdirSync(join(root, folder.dir), { recursive: true, encoding: 'utf8' }).map((f) => `${folder.dir}/${f.split(sep).join('/')}`).filter((f) => /\.ts$/.test(f) && !/\.(load|d)\.ts$/.test(f) && !TEST_FILE.test(f) && !/(^|\/)\+[^/]*$/.test(f))
    } catch {
      return []
    }
  })
}

/** The guards in the route folders, as root-relative paths. */
export function guardsIn(root: string, folders: Folder[] = PAGES): string[] {
  return folders.flatMap((folder) => {
    try {
      return readdirSync(join(root, folder.dir), { recursive: true, encoding: 'utf8' }).map((f) => `${folder.dir}/${f.split(sep).join('/')}`).filter((f) => /(^|\/)\+guard\.[cm]?[jt]s$/.test(f))
    } catch {
      return []
    }
  })
}

/** Throws when a public file sits under a guarded folder (build and dev alike, so it can't pass in dev and leak later). */
export function checkPublicGuards(root: string, publicDir: string | false, folders: Folder[] = PAGES, pages: readonly string[] = []): void {
  const found = publicUnderGuards(publicFiles(publicDir), guardsIn(root, folders), folders, [...pages, ...endpointsIn(root, folders)])
  if (found.length) throw new Error(`clarusjs: public files are served before any route, so their folder's guard never runs for them: ${found.join(', ')}. Move them out of public/ and serve them from an endpoint under the guard.`)
}
