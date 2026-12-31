// sitemap.xml for the built static pages, with each page's last change from git (one `git log` for all of them).
import { execFileSync } from 'node:child_process'
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'
import { basePath } from '../server/head.ts'

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const git = (cwd: string, args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 })

/**
 * The commits git blame skips (#2132): blame.ignoreRevsFile, else .git-blame-ignore-revs at the top of the work tree
 * (the name GitHub reads), one hash per line, # comments. Mechanical commits (a reformat, a rename sweep) listed there
 * don't date a page either.
 */
function ignoredRevs(cwd: string): string[] {
  try {
    const top = git(cwd, ['rev-parse', '--show-toplevel']).trim()
    let file = '.git-blame-ignore-revs'
    try { file = git(cwd, ['config', 'blame.ignoreRevsFile']).trim() || file } catch {} // unset: exits 1
    return readFileSync(resolve(top, file), 'utf8').split('\n').map((l) => l.replace(/#.*/, '').trim().toLowerCase()).filter((l) => /^[0-9a-f]{7,40}$/.test(l))
  } catch {
    return []
  }
}

/**
 * Newest commit time (unix seconds) of every file under `dir` that git knows, by absolute path. One `git log` lists
 * commits newest first with what each changed, so a file's first change seen is its last (#2132): a commit listed in
 * .git-blame-ignore-revs changes no date (a file it adds is still dated by it), and a pure rename keeps the content's
 * date. The whole tree's history is read, so a file moved into `dir` unchanged keeps the date it had outside. A `dir`
 * behind a symlink (a workspace package in node_modules) is read where it really is, keyed by `dir`'s path. Not a git
 * repository (or no git): an empty map. ponytail: one log of every commit and path (0.2 s for 5,000 commits here); a
 * history too big for it can be scoped to the folder again, losing what came in from outside.
 * @internal clarusjs's own build and server code call this; apps don't.
 */
export function gitDates(root: string, dir: string): Map<string, number> {
  const dates = new Map<string, number>()
  // `dir` may be one file too (the docs site dates its changelog so): its folder is read, for that file only
  let shown = resolve(root, dir)
  let real: string
  let file: string | undefined
  let top: string
  let log: string
  let linked = false // behind a symlink: keyed by the real path too (a short name isn't one)
  try {
    linked = realpathSync(shown) !== shown
    // .native: Windows short names (RUNNER~1) long, as git writes them
    real = realpathSync.native(shown)
    if (!statSync(real).isDirectory()) {
      file = real
      real = dirname(real)
      shown = dirname(shown)
    }
    top = realpathSync.native(git(real, ['rev-parse', '--show-toplevel']).trim())
    // -z: file names exactly as they are (git quotes non-ASCII names otherwise), each ended by NUL; \x01 starts a
    // commit. -M: renames as R<score> old new, 100 when the content is the same. Paths from the top of the tree.
    log = git(top, ['log', '--format=%x01%H %ct', '-z', '--name-status', '-M'])
  } catch {
    return dates
  }
  const ignored = ignoredRevs(real)
  const later = new Map<string, string>() // a path older commits name → the path it has now (renamed since)
  const date = (path: string, time: number) => {
    const at = resolve(top, later.get(path) ?? path)
    if (file ? at !== file : !at.startsWith(real + sep)) return // outside what was asked for
    const own = relative(real, at)
    for (const key of linked ? [resolve(shown, own), at] : [resolve(shown, own)]) if (!dates.has(key)) dates.set(key, time)
  }
  for (const commit of log.split('\x01').slice(1)) {
    const [head = '', ...parts] = commit.split('\0').map((p) => p.replace(/^\n+/, ''))
    const [hash = '', at] = head.split(' ')
    const time = Number(at)
    const skip = ignored.some((rev) => hash.startsWith(rev))
    for (let i = 0; i < parts.length; i++) {
      const status = parts[i]!
      if (!status) continue
      if (/^[RC]/.test(status)) {
        const from = parts[++i]!, to = parts[++i]!
        const now = later.get(to) ?? to
        if (status[0] === 'R') later.set(from, now)
        if (status !== 'R100' && !skip) date(to, time) // a rename with changes, or a copy: a change
        continue
      }
      const path = parts[++i]!
      if (status === 'A' || (!skip && status !== 'D')) date(path, time)
    }
  }
  return dates
}

/** Whether `root` is in a shallow clone (#2132), whose oldest commit stands for all history before it. @internal */
export function isShallow(root: string): boolean {
  try { return git(root, ['rev-parse', '--is-shallow-repository']).trim() === 'true' } catch { return false }
}

/**
 * The sitemap: one <url> per page, under the site URL and base; lastmod (unix seconds) as a date when known; images
 * (src as written, resolved against the page's URL) with Google's image extension; translations (hreflang alternates,
 * href resolved the same way) as xhtml:link.
 */
export function sitemapXml(siteUrl: string, base: string, pages: { path: string; lastmod: number | undefined; images?: string[]; alternates?: { hreflang: string; href: string }[] }[]): string {
  // A full-URL (CDN) base moves only the assets: the pages are at the site's root.
  const root = new URL(basePath(base), siteUrl.replace(/\/?$/, '/'))
  const urls = pages.map(({ path, lastmod, images = [], alternates = [] }) => {
    const loc = new URL(`./${path.slice(1)}`, root).href
    const date = lastmod === undefined ? '' : `<lastmod>${new Date(lastmod * 1000).toISOString().slice(0, 10)}</lastmod>`
    const pics = images.map((src) => `<image:image><image:loc>${xml(new URL(src, loc).href)}</image:loc></image:image>`).join('')
    const alts = alternates.map((a) => `<xhtml:link rel="alternate" hreflang="${xml(a.hreflang)}" href="${xml(new URL(a.href, loc).href)}"/>`).join('')
    return `<url><loc>${xml(loc)}</loc>${date}${alts}${pics}</url>\n`
  })
  const ns = (pages.some((p) => p.alternates?.length) ? ' xmlns:xhtml="http://www.w3.org/1999/xhtml"' : '') + (pages.some((p) => p.images?.length) ? ' xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"' : '')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${ns}>\n${urls.join('')}</urlset>\n`
}

/**
 * The sitemap files to write: one sitemap.xml within the protocol's limits (50,000 URLs and 52,428,800 bytes
 * uncompressed a file); past either, sitemap-1.xml, sitemap-2.xml… each within both, and sitemap.xml as their index,
 * so robots.txt and search consoles keep one address. (A single page past the byte limit still gets a file alone.)
 * @internal the build writes these; apps don't call it.
 */
export function sitemapFiles(siteUrl: string, base: string, pages: Parameters<typeof sitemapXml>[2], max = 50_000, maxBytes = 52_428_800): { file: string; xml: string }[] {
  // Each page's <url> in bytes (its own document less an empty one), packed so no file passes either limit.
  const envelope = Buffer.byteLength(sitemapXml(siteUrl, base, [])) + 200 // room for the namespaces a file may need
  const chunks: (typeof pages)[] = [[]]
  let bytes = envelope
  for (const page of pages) {
    const size = Buffer.byteLength(sitemapXml(siteUrl, base, [page])) - envelope + 200
    const chunk = chunks.at(-1)!
    if (chunk.length && (chunk.length >= max || bytes + size > maxBytes)) {
      chunks.push([])
      bytes = envelope
    }
    chunks.at(-1)!.push(page)
    bytes += size
  }
  if (chunks.length === 1) return [{ file: 'sitemap.xml', xml: sitemapXml(siteUrl, base, pages) }]
  const parts = chunks.map((chunk, i) => ({ file: `sitemap-${i + 1}.xml`, xml: sitemapXml(siteUrl, base, chunk), chunk }))
  const root = new URL(basePath(base), siteUrl.replace(/\/?$/, '/'))
  // Each sitemap dated by its newest page (#2132), so a crawler can skip the ones that didn't change
  const newest = (chunk: typeof pages) => chunk.reduce<number | undefined>((max, p) => (p.lastmod !== undefined && (max === undefined || p.lastmod > max) ? p.lastmod : max), undefined)
  const entries = parts.map(({ file, chunk }) => {
    const time = newest(chunk)
    return `<sitemap><loc>${xml(new URL(file, root).href)}</loc>${time === undefined ? '' : `<lastmod>${new Date(time * 1000).toISOString().slice(0, 10)}</lastmod>`}</sitemap>\n`
  }).join('')
  return [...parts.map(({ file, xml }) => ({ file, xml })), { file: 'sitemap.xml', xml: `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}</sitemapindex>\n` }]
}
