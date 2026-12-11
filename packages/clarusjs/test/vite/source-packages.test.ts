// #1163: @clarusjs packages that ship TypeScript sources (ui-primitives maps ./*.js to ./src/*.ts), reached from
// another package's compiled JavaScript (the editor's dist), render on the server: Node can't strip types under
// node_modules, so they're bundled for server rendering, in dev and in the build, with no ssr config in the app.
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder, createServer } from 'vite'
import { beforeAll, expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

let root = ''
const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }

beforeAll(() => {
  root = mkdtempSync(resolve(tmpdir(), 'clarus-src-pkg-'))
  w('node_modules/@clarusjs/fake-prims/package.json', JSON.stringify({ name: '@clarusjs/fake-prims', version: '1.0.0', type: 'module', exports: { './*.js': './src/*.ts' } }))
  w('node_modules/@clarusjs/fake-prims/src/shout.ts', "export const shout = (s: string): string => s.toUpperCase() + '!'\n")
  w('node_modules/@clarusjs/fake-editor/package.json', JSON.stringify({ name: '@clarusjs/fake-editor', version: '1.0.0', type: 'module', exports: { '.': './dist/index.js' } }))
  w('node_modules/@clarusjs/fake-editor/dist/index.js', "import { shout } from '@clarusjs/fake-prims/shout.js'\nexport const greet = (n) => shout('hi ' + n)\n")
  w('src/pages/index.tscl', "<script lang=\"ts\">\n  import { greet } from '@clarusjs/fake-editor'\n</script>\n<h1>{{ greet('ada') }}</h1>\n")
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
})

test('dev: the page renders on the server', async () => {
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { port: 0 }, plugins: [clarusjs()] })
  await server.listen()
  try {
    const res = await fetch(server.resolvedUrls!.local[0]!)
    expect(res.status).toBe(200)
    expect(await res.text()).toMatch(/<h1[^>]*>HI ADA!<\/h1>/)
  } finally {
    await server.close()
  }
}, 60_000)

test('build: the page prerenders', async () => {
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs()] })).buildApp()
  expect(readFileSync(resolve(root, 'dist/client/index.html'), 'utf8')).toMatch(/<h1[^>]*>HI ADA!<\/h1>/)
}, 120_000)
