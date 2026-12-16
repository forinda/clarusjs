// .clarusjs/routes.d.ts and .clarusjs/endpoints.d.ts, written by `clarusjs check` and by the dev server as src/pages
// changes (#1594), so href() and api() are typed in the editor without running check first.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { exportedMethods } from './endpoint-exports.ts'
import { endpointsDeclaration, routesDeclaration } from './generate.ts'

/** A file the server serves as an endpoint, if it exports a method: a .ts under src/pages, not a loader, declaration or +file. */
export const isEndpointFile = (file: string): boolean => /^src\/pages\/(.*\/)?[^/+][^/]*\.ts$/.test(file) && !/\.(load|d)\.ts$/.test(file)

/** Writes both files (only those whose text changed); true when one did. */
export function writeRouteTypes(root: string): boolean {
  const walk = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(resolve(dir, e.name)) : [resolve(dir, e.name)])) : [])
  const files = walk(resolve(root, 'src/pages')).map((f) => relative(root, f).replace(/\\/g, '/'))
  const endpoints = files.filter(isEndpointFile).map((file) => ({ file, methods: exportedMethods(readFileSync(resolve(root, file), 'utf8')) ?? [] }))
  mkdirSync(resolve(root, '.clarusjs'), { recursive: true })
  let changed = false
  for (const [name, text] of [['routes.d.ts', routesDeclaration(files)], ['endpoints.d.ts', endpointsDeclaration(endpoints)]] as const) {
    const at = resolve(root, '.clarusjs', name)
    if (existsSync(at) && readFileSync(at, 'utf8') === text) continue
    writeFileSync(at, text)
    changed = true
  }
  return changed
}
