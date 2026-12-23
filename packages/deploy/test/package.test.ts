// One package, a subpath per platform, no root: importing one adapter loads none of the others.
import { readdirSync, readFileSync } from 'node:fs'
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
  for (const file of readdirSync(src)) {
    const imports = [...readFileSync(resolve(src, file), 'utf8').matchAll(/^import\b.*?from\s+'([^']+)'/gm)].map((m) => m[1]!)
    for (const spec of imports) expect(spec.startsWith('node:') || spec === 'clarusjs/plugin', `${file}: ${spec}`).toBe(true)
    expect(readFileSync(resolve(src, file), 'utf8'), file).toMatch(/^import type \{[^}]*\} from 'clarusjs\/plugin'$/m)
  }
})
