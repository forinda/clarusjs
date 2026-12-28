// #824 P5: a CSS error in a component's <style> is reported at the component's own line, not in the gathered
// .clarusjs/styles sheet the build minifies.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

function site(files: Record<string, string>) {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-css-errors-'))
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'), { recursive: true })
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}
const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
const build = async (root: string) => (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs()] })).buildApp()

test('a CSS error in a scoped <style> names the component, its line and column', async () => {
  const root = site({
    'src/pages/index.tscl': '<div><ok /><x /></div>\n',
    // Another component before it in the sheet, with an @import moved to the sheet's top.
    'src/components/ok.tscl': '<p class="ok">ok</p>\n\n<style scoped>\n@import "./ok-base.css";\n.ok { color: green; }\n</style>\n',
    'src/components/ok-base.css': '.ok { margin: 0; }\n',
    'src/components/x.tscl': '<div class="a">\n  <p>x</p>\n</div>\n\n<style scoped>\n.a {\n  color: red;\n}\n.b > {\n  color: blue;\n}\n</style>\n',
  })
  await expect(build(root)).rejects.toThrow(/^src\/components\/x\.tscl:9:5 Invalid dangling combinator in selector/)
}, 120_000)

test('a second <style> block and a plain <style> are located too', async () => {
  const root = site({
    'src/pages/index.tscl': '<y />\n',
    'src/components/y.tscl': '<p class="y">y</p>\n\n<style scoped>\n.y { color: red; }\n</style>\n\n<style>\nbody { margin: 0; }\n.z > {\n  color: blue;\n}\n</style>\n',
  })
  await expect(build(root)).rejects.toThrow(/^src\/components\/y\.tscl:9:5 Invalid dangling combinator in selector/)
}, 120_000)

test("standard selectors the minifier doesn't know yet don't warn; a misspelt one still does", async () => {
  const root = site({
    'src/pages/index.tscl': '<nav class="toc"><a href="#a">A</a></nav>\n\n<style>\n.toc a:target-current { color: red; }\n.toc::scroll-button(*) { color: red; }\n.toc a:hovr { color: blue; }\n</style>\n',
  })
  const warned: string[] = []
  const logger = { ...quiet, warn: (m: string) => { warned.push(m) }, warnOnce: (m: string) => { warned.push(m) } }
  await (await createBuilder({ root, configFile: false, customLogger: logger, plugins: [clarusjs()] })).buildApp()
  const heads = warned.map((w) => w.split('\n')[0]).join('\n')
  expect(heads).not.toMatch(/'(?:target-current|scroll-button)'/)
  expect(heads).toMatch(/'hovr' is not recognized/)
}, 120_000)

// #1882 review
test('a one-line <style> and two blocks: the error is at its own line and column', async () => {
  const root = site({
    'src/pages/index.tscl': '<p>x</p>\n<style>.a > {color:red}</style>\n\n<style>.b {color:blue}</style>\n',
  })
  await expect(build(root)).rejects.toThrow(/^src\/pages\/index\.tscl:2:12 Invalid dangling combinator/)
}, 120_000)

test("an error in a component after one whose CSS doesn't end its line names the right component", async () => {
  const root = site({
    'src/pages/index.tscl': '<div><a-one /><b-two /></div>\n',
    'src/components/a-one.tscl': '<p class="a">a</p>\n<style>.a{color:red}</style>',
    'src/components/b-two.tscl': '<p class="b">b</p>\n\n<style>\n.b > {\n  color: blue;\n}\n</style>\n',
  })
  await expect(build(root)).rejects.toThrow(/^src\/components\/b-two\.tscl:4:/)
}, 120_000)

test("a new selector written with the wrong colons still warns", async () => {
  const root = site({ 'src/pages/index.tscl': '<p class="t">x</p>\n\n<style>\n.t a::target-current { color: red; }\n.t:scroll-marker { color: red; }\n</style>\n' })
  const warned: string[] = []
  const logger = { ...quiet, warn: (m: string) => { warned.push(m) }, warnOnce: (m: string) => { warned.push(m) } }
  await (await createBuilder({ root, configFile: false, customLogger: logger, plugins: [clarusjs()] })).buildApp()
  const heads = warned.map((w) => w.split('\n')[0]).join('\n')
  expect(heads).toMatch(/'target-current' is not recognized as a valid pseudo-element/)
  expect(heads).toMatch(/'scroll-marker' is not recognized as a valid pseudo-class/)
}, 120_000)

test("the app's own logger is used as given: a frozen one works, and it isn't changed", async () => {
  const root = site({ 'src/pages/index.tscl': '<nav class="toc"><a href="#a">A</a></nav>\n\n<style>\n.toc a:target-current { color: red; }\n</style>\n' })
  const warned: string[] = []
  const warn = (m: string) => { warned.push(m) }
  const logger = Object.freeze({ ...quiet, warn, warnOnce: warn })
  await (await createBuilder({ root, configFile: false, customLogger: logger, plugins: [clarusjs()] })).buildApp()
  expect(logger.warn).toBe(warn)
  expect(warned.map((w) => w.split('\n')[0]).join('\n')).not.toMatch(/target-current/)
}, 120_000)
