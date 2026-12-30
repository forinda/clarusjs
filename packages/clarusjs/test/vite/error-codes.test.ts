// #2076: vite build and the dev server say a compile error's code and where it's explained, as clarusjs check does,
// under the message (its first line stays as it was), and give Vite the place, so it draws the source frame. A coded
// warning gets the same line.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder, createServer } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

function project(files: Record<string, string>): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-vite-codes-'))
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}

test('a compile error: its first line as before, then its code and page; its place and source frame for Vite', async () => {
  const root = project({
    'src/pages/index.tscl': "@import infoCard from '../components/info-card.tscl'\n<info-card />\n",
    'src/components/info-card.tscl': '<h2>card</h2>\n<p>two roots</p>\n',
  })
  const logger = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
  const err = await (await createBuilder({ root, configFile: false, customLogger: logger, plugins: [clarusjs()] })).buildApp().then(() => undefined, (e: { errors?: { message: string; loc?: { file?: string; line: number; column: number }; frame?: string }[] }) => e.errors?.[0])
  expect(err).toBeDefined()
  const lines = err!.message.split('\n')
  expect(lines[0]).toMatch(/src[\\/]components[\\/]info-card\.tscl:2:1 a component has one root element/)
  expect(lines).toContain('see clarusjs explain CL0049, or https://clarusjs.com/errors/CL0049')
  expect(err!.loc).toMatchObject({ line: 2, column: 0 })
  expect(err!.loc!.file).toMatch(/src[\\/]components[\\/]info-card\.tscl$/)
  expect(err!.frame).toContain('<p>two roots</p>')
}, 60_000)

test('a coded compile warning names its code and page too', async () => {
  const root = project({ 'src/pages/index.tscl': "<script>\n  let rows = state([{ id: 1 }])\n</script>\n<ul>\n  @for (row of rows) {\n    <li><input type=\"checkbox\" /> {{ row.id }}</li>\n  }\n</ul>\n" })
  const warnings: string[] = []
  const logger = { info() {}, warn: (m: string) => warnings.push(m), warnOnce: (m: string) => warnings.push(m), error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
  await (await createBuilder({ root, configFile: false, customLogger: logger, plugins: [clarusjs()] })).buildApp()
  const w = warnings.find((m) => m.includes('src/pages/index.tscl:5'))
  expect(w, warnings.join('\n---\n')).toContain('see clarusjs explain CL0038, or https://clarusjs.com/errors/CL0038')
}, 60_000)

test('the dev server: the same code line, place and frame on the error its overlay shows', async () => {
  const root = project({ 'src/components/info-card.tscl': '<h2>card</h2>\n<p>two roots</p>\n', 'src/pages/index.tscl': '<h1>Home</h1>\n' })
  const logger = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
  const server = await createServer({ root, configFile: false, customLogger: logger, server: { middlewareMode: true, ws: false }, plugins: [clarusjs()] })
  try {
    const err = await server.environments.ssr.transformRequest('/src/components/info-card.tscl').then(() => undefined, (e: { message: string; loc?: { line: number; column: number }; frame?: string }) => e)
    expect(err).toBeDefined()
    expect(err!.message).toContain('see clarusjs explain CL0049, or https://clarusjs.com/errors/CL0049')
    expect(err!.loc).toMatchObject({ line: 2, column: 0 })
    expect(err!.frame).toContain('<p>two roots</p>')
  } finally {
    await server.close()
  }
}, 60_000)

test("an error found while looking for islands (before Vite's transforms) names its code too", async () => {
  const root = project({ 'src/pages/index.tscl': '<h1>Home</h1>\n<p>{{ title </p>\n' })
  const logger = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
  const err = await createBuilder({ root, configFile: false, customLogger: logger, plugins: [clarusjs()] }).then((b) => b.buildApp()).then(() => undefined, (e: Error) => e)
  expect(err).toBeDefined()
  const lines = err!.message.split('\n')
  expect(lines[0]).toMatch(/src[\\/]pages[\\/]index\.tscl:2:4 unclosed \{\{$/)
  expect(lines[1]).toBe('see clarusjs explain CL0019, or https://clarusjs.com/errors/CL0019')
}, 60_000)

test("a page source's error keeps its code line, without a place in the converted text Vite would draw from the original", async () => {
  // The converter adds lines, so the compiler's line is the converted text's, not the .note file's.
  const root = project({ 'src/pages/index.note': 'hello\nsecond\nthird\nunrelated fourth line\n', 'src/pages/about.tscl': '<h1>About</h1>\n' })
  const logger = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
  const plugin = clarusjs({ sources: [{ extension: '.note', toTscl: (code) => `\n\n\n<p>{{ ${code.split('\\n')[0]} </p>\n` }] })
  const server = await createServer({ root, configFile: false, customLogger: logger, server: { middlewareMode: true, ws: false }, plugins: [plugin] })
  try {
    const err = await server.environments.ssr.transformRequest('/src/pages/index.note').then(() => undefined, (e: { message: string; loc?: unknown; frame?: string }) => e)
    expect(err).toBeDefined()
    expect(err!.message).toContain('see clarusjs explain CL0019, or https://clarusjs.com/errors/CL0019')
    expect(err!.frame ?? '').not.toContain('unrelated fourth line')
  } finally {
    await server.close()
  }
}, 60_000)
