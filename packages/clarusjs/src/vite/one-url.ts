// One URL per page (SEO): the other forms of a page's URL, which `clarusjs serve` and `vite preview` answer with a 301 to
// it. Shared, so the two answer alike (#1857 review).
import { readFileSync } from 'node:fs'

/** A form of a page's URL that isn't its one URL: the page's path, and how much of the path to cut for it. */
export type Alias = {
  /** The page's path ('' for the root: its URL keeps the slash). */
  page: string
  /** The characters the form adds to the page's path, cut from the end. */
  cut: number
  /** For a `<path>.html` copy (or its .br / .gz): the copy's own path, to tell the build's copy from a public file. */
  copy?: string
}

/**
 * The page `path` (decoded, in the base) is another form of: its trailing slash, its `<path>.html` copy, or its own
 * `<path>/index.html`, each with the precompressed `.br` / `.gz` files asked for by name. The root's slash is its own.
 */
export function alias(path: string): Alias | undefined {
  if (path === '/') return undefined
  if (path.endsWith('/')) return { page: path.slice(0, -1), cut: 1 }
  const named = /(?:\/index|[^/])(\.html(?:\.br|\.gz)?)$/i.exec(path)
  if (!named) return undefined
  if (/^\/index/i.test(named[0])) return { page: path.slice(0, -named[0].length), cut: named[0].length }
  const page = path.slice(0, -named[1]!.length)
  return { page, cut: named[1]!.length, copy: `${page}.html` }
}

/**
 * Where the redirect goes: `encoded` (the path as sent) without the same suffix, the root's slash kept. None when the
 * path as sent doesn't end in that suffix (an escaped one, /guide%2f, isn't cut in half).
 */
export function aliasTarget(encoded: string, path: string, a: Alias): string | undefined {
  if (encoded.slice(-a.cut).toLowerCase() !== path.slice(-a.cut).toLowerCase()) return undefined
  return encoded.slice(0, -a.cut) + (a.page ? '' : '/')
}

/**
 * Whether a `<path>.html` file is the build's copy of the page (the same bytes as its `<path>/index.html`), not a
 * public file of its own beside it (which the build leaves as it is, and which is served as it is). A missing copy
 * counts as one: the page answers for it.
 */
export function isCopy(copyFile: string | undefined, pageFile: string): boolean {
  if (!copyFile) return true
  try { return readFileSync(copyFile).equals(readFileSync(pageFile)) } catch { return false }
}
