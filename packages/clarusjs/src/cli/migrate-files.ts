// clarusjs migrate over files: the .tscl files under the given paths, each through migrate(). Node only.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { migrate } from './migrate.ts'
import { migrateConfig } from './migrate-config.ts'

const tsclUnder = (path: string): string[] =>
  statSync(path).isDirectory()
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
  for (const file of [...paths.flatMap(tsclUnder), ...configs]) {
    const source = readFileSync(file, 'utf8')
    const name = relative(root, file)
    const out = (file.endsWith('.tscl') ? migrate : migrateConfig)(source, name)
    notes.push(...out.notes)
    if (out.code === source) continue
    changed.push(name)
    if (write) writeFileSync(file, out.code)
  }
  return { changed, notes }
}
