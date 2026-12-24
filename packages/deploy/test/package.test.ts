// One package, a subpath per platform, no root: importing one adapter loads none of the others.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

const pkg = JSON.parse(readFileSync(resolve(import.meta.dirname, '../package.json'), 'utf8'))

test('exports list only the platform subpaths: no root index or barrel', () => {
  expect(Object.keys(pkg.exports)).toEqual(['./netlify', './vercel', './cloudflare', './cpanel'])
  expect(Object.keys(pkg.publishConfig.exports)).toEqual(['./netlify', './vercel', './cloudflare', './cpanel'])
})

test('no dependencies; each adapter imports only Node and clarusjs types, never another adapter', () => {
  expect(pkg.dependencies).toBeUndefined()
  const src = resolve(import.meta.dirname, '../src')
  for (const file of readdirSync(src).filter((f) => f.endsWith('.ts'))) {
    const imports = [...readFileSync(resolve(src, file), 'utf8').matchAll(/^import\b.*?from\s+'([^']+)'/gm)].map((m) => m[1]!)
    for (const spec of imports) expect(spec.startsWith('node:') || spec === 'clarusjs/plugin', `${file}: ${spec}`).toBe(true)
    expect(readFileSync(resolve(src, file), 'utf8'), file).toMatch(/^import type \{[^}]*\} from 'clarusjs\/plugin'$/m)
  }
})

test('#1799: the storage modules cpanelStorage() runs on the server import only Node, clarusjs and each other', () => {
  const src = resolve(import.meta.dirname, '../src')
  for (const dir of ['storage', 'cpanel-storage'])
    for (const file of readdirSync(resolve(src, dir))) {
      const imports = [...readFileSync(resolve(src, dir, file), 'utf8').matchAll(/^import\b.*?from\s+'([^']+)'/gm)].map((m) => m[1]!)
      for (const spec of imports) expect(/^(node:|clarusjs\/(server|env)$|\.\.\/storage\/|\.\/)/.test(spec), `${dir}/${file}: ${spec}`).toBe(true)
    }
})

test.skipIf(!existsSync(resolve(import.meta.dirname, '../dist/cpanel.d.ts')))('#1799: the published declarations keep app.files: the provider module is reachable from cpanel.d.ts', () => {
  const dist = resolve(import.meta.dirname, '../dist')
  expect(readFileSync(resolve(dist, 'cpanel.d.ts'), 'utf8')).toMatch(/import\(["']\.\/cpanel-storage\/server\.[jt]s["']\)/)
  expect(readFileSync(resolve(dist, 'cpanel-storage/server.d.ts'), 'utf8')).toMatch(/interface App \{\s*files: Files;?\s*\}/)
})
