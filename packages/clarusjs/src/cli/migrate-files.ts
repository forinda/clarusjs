// clarusjs migrate over files: the .tscl files under the given paths, each through migrate(). Node only.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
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
    notes.push(...out.notes)
    if (out.code === source) continue
    changed.push(name)
    if (write) writeFileSync(file, out.code)
  }
  return { changed, notes }
}
