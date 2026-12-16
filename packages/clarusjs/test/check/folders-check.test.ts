// #1620: `clarusjs check` reads the route folders the plugin's options name: pages, their routes and endpoints from
// each folder, at its prefix.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test, vi } from 'vitest'
import { check } from '../../src/cli/check.ts'
import { resolveFolders } from '../../src/vite/folders.ts'

vi.setConfig({ testTimeout: 30_000 })
const typescript = resolve(import.meta.dirname, '../../node_modules/typescript')
const folders = resolveFolders({ pages: [{ dir: 'site' }, { dir: 'src/marketing', prefix: '/promo' }], api: { dirs: [{ dir: 'src/api', prefix: '/api' }] } })

function project(files: Record<string, string>): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-folders-check-'))
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(resolve(root, file)), { recursive: true })
    writeFileSync(resolve(root, file), text)
  }
  return root
}

test('routes and endpoints come from each folder, at its prefix', () => {
  const root = project({
    'site/index.tscl': '<h1>Home</h1>\n',
    'src/marketing/sale/[id].tscl': '@input id: string\n<h1>{{ id }}</h1>\n',
    'src/api/items.ts': 'export const GET = () => Response.json([])\n',
  })
  const result = check({ root, typescript, folders })
  expect(result.diagnostics).toEqual([])
  const routes = readFileSync(resolve(root, '.clarusjs/routes.d.ts'), 'utf8')
  expect(routes).toContain('"/": {}')
  expect(routes).toContain('"/promo/sale/[id]": { id: string }')
  expect(readFileSync(resolve(root, '.clarusjs/endpoints.d.ts'), 'utf8')).toContain('"/api/items": { GET: typeof import("../src/api/items.ts").GET }')
})

test('a page in a moved folder is type-checked, and two files of one route are reported', () => {
  const root = project({
    'site/index.tscl': '@input n: number\n<b>{{ n.nope }}</b>\n',
    'src/marketing/a.tscl': '<p>a</p>\n',
    'src/marketing/a/index.tscl': '<p>a</p>\n',
  })
  const result = check({ root, typescript, folders })
  expect(result.diagnostics.map((d) => `${d.file}: ${d.message}`)).toEqual(expect.arrayContaining([
    expect.stringMatching(/^site\/index\.tscl: .*nope/),
    expect.stringMatching(/src\/marketing\/a\.tscl and src\/marketing\/a\/index\.tscl are both the page \/promo\/a/),
  ]))
})
