// #897·6: dist/server.js bundles Volar, its services and the clarusjs compiler, so `npm audit` sees no dependencies.
// The build lists what it bundled in dist/bundled.json: each package and version once, with its license.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

const pkgDir = resolve(import.meta.dirname, '..')

test('#897·6: the build lists every package bundled into dist/server.js, with its version and license', () => {
  const list = JSON.parse(readFileSync(resolve(pkgDir, 'dist/bundled.json'), 'utf8')) as { name: string; version: string; license: string }[]
  const names = list.map((p) => p.name)
  // each package and version once (vscode-languageserver-types comes in several), sorted
  const keys = list.map((p) => `${p.name}@${p.version}`)
  expect(new Set(keys).size).toBe(keys.length)
  expect(names).toEqual([...names].sort())
  for (const p of list) {
    expect(p.version, p.name).toMatch(/^\d+\.\d+\.\d+/)
    expect(typeof p.license, p.name).toBe('string')
  }
  // the version is the one installed, as read from its own package.json
  const require = createRequire(resolve(pkgDir, 'package.json'))
  for (const name of ['@volar/language-server', '@volar/language-core', 'vscode-languageserver']) {
    expect(names, name).toContain(name)
    if (name.startsWith('@volar/')) expect(list.filter((p) => p.name === name).map((p) => p.version)).toContain((require(`${name}/package.json`) as { version: string }).version)
  }
  expect(names).toContain('clarusjs')
  expect(names).not.toContain('@clarusjs/language-server') // its own code isn't a dependency
})
