// <icon> through the whole pipeline: the Vite plugin (build and dev) and clarusjs check find icons in the sets the
// project installs.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder, createServer } from 'vite'
import { expect, test } from 'vitest'
import { check } from '../../src/cli/check.ts'
import clarusjs from '../../src/vite/plugin.ts'

const typescript = resolve(import.meta.dirname, '../../node_modules/typescript')
const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }

function install(root: string, prefix: string, icons: Record<string, { body: string }>): void {
  const dir = resolve(root, 'node_modules/@iconify-json', prefix)
  mkdirSync(dir, { recursive: true })
  writeFileSync(resolve(dir, 'package.json'), JSON.stringify({ name: `@iconify-json/${prefix}`, exports: { './icons.json': './icons.json' } }))
  writeFileSync(resolve(dir, 'icons.json'), JSON.stringify({ prefix, width: 24, height: 24, icons }))
}
function site(page: string): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-icons-'))
  writeFileSync(resolve(root, 'package.json'), '{ "type": "module" }')
  mkdirSync(resolve(root, 'src/pages'), { recursive: true })
  writeFileSync(resolve(root, 'src/pages/index.tscl'), page)
  install(root, 'test', { rocket: { body: '<path d="M4 20 20 4"/>' } })
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}
const PAGE = '<html><head><title>Icons</title></head><body><h1><icon name="test:rocket" /> Launch</h1></body></html>\n'

test('vite build: the icon is inline SVG in the page, and no JavaScript ships for it', async () => {
  const root = site(PAGE)
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs()] })).buildApp()
  const html = readFileSync(resolve(root, 'dist/client/index.html'), 'utf8')
  expect(html).toContain('<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" data-icon="test:rocket" aria-hidden="true"')
  expect(html).toContain('<path d="M4 20 20 4"/></svg> Launch</h1>')
  expect(html).not.toContain('<script')
  // The page loads no script, and no built script carries the icon.
  const scripts = (readdirSync(resolve(root, 'dist/client'), { recursive: true }) as string[]).filter((f) => f.endsWith('.js'))
  for (const f of scripts) expect(readFileSync(resolve(root, 'dist/client', f), 'utf8')).not.toContain('M4 20 20 4')
}, 120_000)

test('dev: a set installed after the error is found on the next request, without a restart', async () => {
  const root = site(PAGE.replace('test:rocket', 'late:star'))
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { port: 0 }, plugins: [clarusjs()] })
  await server.listen()
  try {
    const url = server.resolvedUrls!.local[0]!
    const before = await fetch(url)
    expect(await before.text()).toContain("no icon set 'late': install it with pnpm add -D @iconify-json/late")
    install(root, 'late', { star: { body: '<circle r="1"/>' } })
    server.moduleGraph.invalidateAll()
    expect(await (await fetch(url)).text()).toContain('<circle r="1"/></svg>')
  } finally {
    await server.close()
  }
}, 60_000)

test('clarusjs check: an unknown icon is an error at its line and column, with the closest name', () => {
  const root = site('<p>\n  <icon name="test:rockt" /></p>\n')
  const result = check({ root, typescript })
  expect(result.diagnostics.map((d) => `${d.file}:${d.line}:${d.column} ${d.severity} ${d.message}`)).toContain(
    "src/pages/index.tscl:2:3 error no icon 'rockt' in test (did you mean 'rocket'?)",
  )
})

test('clarusjs check: a known icon is no error', () => {
  const root = site('<p><icon name="test:rocket" /></p>\n')
  expect(check({ root, typescript }).diagnostics.filter((d) => d.severity === 'error')).toEqual([])
})

// #2135: a map imported from a module, shared by two components
const SHARED = {
  'src/nav-icons.ts': "export const NAV = { home: 'test:rocket', team: 'test:star' } as const\n",
  'src/components/nav-item.tscl': "<script lang=\"ts\">\n  import { NAV } from '~/nav-icons.ts'\n  const { k } = defProps<{ k: keyof typeof NAV }>()\n</script>\n<a href=\"#\"><icon [name]=\"k\" [map]=\"NAV\" /> {{ k }}</a>\n",
  'src/components/nav-tab.tscl': "@import { NAV } from '../nav-icons.ts'\n<script lang=\"ts\">\n  let k = state<keyof typeof NAV>('home')\n</script>\n<button type=\"button\" (click)=\"k = 'team'\"><icon [name]=\"k\" [map]=\"NAV\" /></button>\n",
}
function shared(page: string, more: Record<string, string> = {}): string {
  const root = site(page)
  install(root, 'test', { rocket: { body: '<path d="M4 20 20 4"/>' }, star: { body: '<circle r="1"/>' } })
  for (const [path, text] of Object.entries({ ...SHARED, ...more })) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  return root
}

test('#2135 vite build: two components share a map from a module; the stateless one ships nothing, the island only its icons', async () => {
  const root = shared('<html><head><title>N</title></head><body><nav-item k="team" /><nav-tab /></body></html>\n')
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs()] })).buildApp()
  const html = readFileSync(resolve(root, 'dist/client/index.html'), 'utf8')
  expect(html).toMatch(/<a href="#"[^>]*><svg[^>]*><circle r="1"\/><\/svg> team<\/a>/)
  expect(html).not.toContain('c="nav-item"') // not an island
  expect(html).toContain('c="nav-tab"')
})

test('#2135 dev: an edited map module draws the new icon, without a restart', async () => {
  const root = shared('<html><head><title>N</title></head><body><nav-item k="home" /></body></html>\n')
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { port: 0 }, plugins: [clarusjs()] })
  await server.listen()
  try {
    const url = server.resolvedUrls!.local[0]!
    expect(await (await fetch(url)).text()).toContain('<path d="M4 20 20 4"/></svg>')
    writeFileSync(resolve(root, 'src/nav-icons.ts'), "export const NAV = { home: 'test:star', team: 'test:star' } as const\n")
    await expect.poll(async () => (await (await fetch(url)).text()).includes('<circle r="1"/></svg>'), { timeout: 20_000 }).toBe(true)
  } finally {
    await server.close()
  }
}, 60_000)

test('#2135 clarusjs check: [name] is typed against an imported map\'s keys, and a missing export is an error at the tag', () => {
  const root = shared('<p><nav-item k="home" /></p>\n', {
    'src/components/bad-key.tscl': "<script lang=\"ts\">\n  import { NAV } from '~/nav-icons.ts'\n  const { k } = defProps<{ k: string }>()\n</script>\n<p><icon [name]=\"k\" [map]=\"NAV\" /></p>\n",
    'src/components/no-export.tscl': "@import { GONE } from '../nav-icons.ts'\n<p><icon [name]=\"'a'\" [map]=\"GONE\" /></p>\n",
  })
  const errors = check({ root, typescript }).diagnostics.filter((d) => d.severity === 'error').map((d) => `${d.file}:${d.line} ${d.message}`)
  expect(errors).toContainEqual(expect.stringMatching(/^src\/components\/bad-key\.tscl:5 .*not assignable to parameter of type '"home" \| "team"'/))
  expect(errors).toContain("src/components/no-export.tscl:2 [map] GONE: '../nav-icons.ts' has no export const GONE = { … } (an object literal of 'set:name' strings)")
  expect(errors.filter((e) => !/bad-key|no-export/.test(e))).toEqual([])
}, 120_000)
