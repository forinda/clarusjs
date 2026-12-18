// A page's folder layouts (#456): the +layout.tscl files in its folder and the folders above it, up to src/pages.
// Only node:fs and node:path, so the language server bundles it without the plugin's graph (#847).
import { existsSync } from 'node:fs'
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path'

/**
 * The app a file is a page of, for the editor, which has no Vite root: the folder above its innermost src/pages, a
 * monorepo's package too. Either separator: TypeScript hands the content mapper Windows paths written with `/`.
 */
export function appRootOf(file: string): string | undefined {
  const m = /^(.*)([\\/])src[\\/]pages[\\/]/.exec(file)
  // A drive's root keeps its separator: C: alone is that drive's current folder.
  return m ? (m[1] && !/^[A-Za-z]:$/.test(m[1]) ? m[1] : m[1] + m[2]) : undefined
}

/**
 * A page's folder layouts, outermost first, as root paths (`/src/pages/docs/+layout.tscl`); undefined for a file that
 * isn't a page: outside the page folders (`dirs`, from the root), or a + file (a layout, a guard), as `isPageFile`
 * (server/handler.ts) has it.
 * ponytail: the editor (appRootOf, no Vite config) knows src/pages only; pages in other folders get their layouts from
 * `clarusjs check` and the build.
 */
export function folderLayouts(root: string, file: string, dirs: string[] = ['src/pages']): string[] | undefined {
  const pages = dirs.map((d) => resolve(root, d)).find((d) => { const r = relative(d, file); return !r.startsWith('..') && !isAbsolute(r) })
  if (!pages) return undefined
  const rel = relative(pages, file)
  if (/(^|[\\/])\+[^\\/]*$/.test(rel)) return undefined
  // In dev, adding or removing a +layout.tscl compiles the pages under it again (configureServer: relayout).
  const out: string[] = []
  const folders = dirname(rel) === '.' ? [] : dirname(rel).split(sep)
  // X.tscl counts as inside X/ (#847·8), as for guards and config layouts: /admin gets admin/+layout.tscl.
  const name = basename(rel).replace(/\.[^.]+$/, '')
  if (name !== 'index') folders.push(name)
  for (let i = 0; i <= folders.length; i++) {
    const layout = resolve(pages, ...folders.slice(0, i), '+layout.tscl')
    if (existsSync(layout)) out.push(`/${relative(root, layout).split(sep).join('/')}`)
  }
  return out
}
