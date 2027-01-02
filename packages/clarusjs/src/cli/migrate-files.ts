// clarusjs migrate over files: the .tscl files under the given paths, each through migrate(). Node only.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { migrate } from './migrate.ts'
import { migrateConfig } from './migrate-config.ts'

const tsclUnder = (path: string): string[] =>
  !existsSync(path) ? [] : statSync(path).isDirectory()
    ? readdirSync(path).filter((n) => n !== 'node_modules' && !n.startsWith('.')).flatMap((n) => tsclUnder(join(path, n)))
    : path.endsWith('.tscl') ? [path] : []

/**
 * Each .tscl file under `paths` that migrate() would change (written with `write`), and its notes; and the project's
 * vite.config in `root` (#1689: its deprecated adapter option).
 */
export function migrateFiles(paths: string[], write: boolean, root = process.cwd()): { changed: string[]; notes: string[] } {
  const changed: string[] = []
  const notes: string[] = []
  const configs = ['ts', 'mts', 'js', 'mjs'].map((x) => join(root, `vite.config.${x}`)).filter(existsSync)
  // A path that isn't there is a note, not a stack (#2023)
  for (const path of paths) if (!existsSync(path)) notes.push(`${relative(root, path) || path}: no such file or folder`)
  // #2243: what 0.38 changed without an error, said once per group folder
  const titled = configs.some((c) => /\btitleTemplate\b/.test(readFileSync(c, 'utf8')))
  const groups = new Set<string>()
  const changedIn038 = (name: string, source: string, titled: boolean): string[] => {
    const parts = name.split(/[\\/]/)
    const at = parts.lastIndexOf('pages')
    if (at < 0) return []
    const out: string[] = []
    const group = parts.findIndex((p, i) => i > at && i < parts.length - 1 && /^\(.+\)$/.test(p))
    if (group > 0) {
      const folder = parts.slice(0, group + 1).join('/')
      if (!groups.has(folder)) {
        groups.add(folder)
        const route = parts.slice(at + 1).join('/').replace(/(^|\/)index\.tscl$|\.tscl$/, '')
        const moved = '/' + route.split('/').filter((p) => !/^\(.+\)$/.test(p)).join('/')
        out.push(`${parts.slice(0, group + 1).join(sep)}: since 0.38 a (group) folder isn't part of the URL: its pages moved (/${route} is ${moved}). Redirect the old addresses if they were linked`)
      }
    }
    // a page's <cl-head> <title> without template="…": titleTemplate wraps it since 0.38
    if (titled && /<cl-head\b[\s\S]*?<title(?![^>]*\btemplate\b)[^>]*>[\s\S]*?<\/cl-head>/i.test(source)) {
      out.push(`${name}: since 0.38 head.titleTemplate wraps a page's <cl-head> <title> too: write <title template="false"> to keep it as written`)
    }
    return out
  }
  for (const file of [...paths.flatMap(tsclUnder), ...configs]) {
    const source = readFileSync(file, 'utf8')
    const name = relative(root, file)
    let out: { code: string; notes: string[] }
    // One file that doesn't parse is noted and left as is; the others are still migrated (#2023)
    try { out = (file.endsWith('.tscl') ? migrate : migrateConfig)(source, name) } catch (err) {
      if (!(err instanceof Error)) throw err
      // A located error starts with the file already; a raw parser one doesn't (#2023 review)
      notes.push(`${err.message.startsWith(name) ? '' : `${name}: `}${err.message} (not migrated)`)
      continue
    }
    notes.push(...out.notes, ...(file.endsWith('.tscl') ? changedIn038(name, source, titled) : []))
    if (out.code === source) continue
    changed.push(name)
    if (write) writeFileSync(file, out.code)
  }
  return { changed, notes }
}
