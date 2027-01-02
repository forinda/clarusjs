// .clarusjs/routes.d.ts and .clarusjs/endpoints.d.ts, written by `clarusjs check` and by the dev server as src/pages
// changes (#1594), so href() and api() are typed in the editor without running check first.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { exportedMethods } from './endpoint-exports.ts'
import { endpointsDeclaration, routesDeclaration, routeTypesDeclarations } from './generate.ts'
import { folderOf, PAGES, TEST_FILE, type Folder } from '../server/folders.ts'

/** A file the server serves as an endpoint, if it exports a method: a .ts in a route folder, not a loader, declaration or +file. */
export const isEndpointFile = (file: string, folders: Folder[] = PAGES): boolean => {
  const rest = folderOf(file, folders)?.rest
  return rest !== undefined && /^(.*\/)?[^/+_][^/]*\.ts$/.test(rest) && !/\.(load|d)\.ts$/.test(rest) && !TEST_FILE.test(rest)
}

// Each endpoint file's methods by its path, kept until its size or mtime changes: the dev server writes the types on
// every save under src/pages, so only the saved file is parsed again (#1604).
const methodsCache = new Map<string, { stamp: string; methods: string[] | null }>()

/** The methods `file` (absolute) exports, parsed again only once it changes (null: export *). @internal */
export function methodsOf(file: string): string[] | null {
  const { size, mtimeMs } = statSync(file)
  const stamp = `${size}:${mtimeMs}`
  const hit = methodsCache.get(file)
  if (hit?.stamp === stamp) return hit.methods
  const methods = exportedMethods(readFileSync(file, 'utf8'))
  methodsCache.set(file, { stamp, methods })
  return methods
}

/** Writes them (only those whose text changed), and each route folder's .clarusjs/types/…/$types.d.ts (#1725); true when one changed. */
export function writeRouteTypes(root: string, folders: Folder[] = PAGES): boolean {
  const walk = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(resolve(dir, e.name)) : [resolve(dir, e.name)])) : [])
  const files = folders.flatMap((f) => walk(resolve(root, f.dir))).map((f) => relative(root, f).replace(/\\/g, '/'))
  const endpoints = files.filter((f) => isEndpointFile(f, folders)).map((file) => ({ file, methods: methodsOf(resolve(root, file)) }))
  mkdirSync(resolve(root, '.clarusjs'), { recursive: true })
  let changed = false
  for (const [name, text] of [['routes.d.ts', routesDeclaration(files, folders)], ['endpoints.d.ts', endpointsDeclaration(endpoints, folders)]] as const) {
    const at = resolve(root, '.clarusjs', name)
    if (existsSync(at) && readFileSync(at, 'utf8') === text) continue
    writeFileSync(at, text)
    changed = true
  }
  // Each folder's ./$types; one whose folder has no route left goes
  const types = resolve(root, '.clarusjs/types')
  const wanted = new Map(routeTypesDeclarations(files, (f) => isEndpointFile(f, folders), folders).map(([file, text]) => [resolve(types, file), text]))
  for (const old of walk(types)) if (!wanted.has(old)) { rmSync(old); changed = true }
  for (const [at, text] of wanted) {
    if (existsSync(at) && readFileSync(at, 'utf8') === text) continue
    mkdirSync(dirname(at), { recursive: true })
    writeFileSync(at, text)
    changed = true
  }
  return changed
}
