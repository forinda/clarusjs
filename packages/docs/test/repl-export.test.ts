// #1390: the playground's code as a ready-to-run Vite project (a .zip): it installs and builds as it stands.
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import { projectFiles, zip } from '../src/repl/export.ts'
import { BASE_CSS } from '../src/repl/base-css.ts'

const app = '<script>\n  let n = state(0)\n</script>\n<button type="button" (click)="n++">Clicked {{ n }}</button>\n'

test('the project: package.json with clarusjs and Vite, the config, the page and its stylesheet', () => {
  const files = projectFiles(app, BASE_CSS)
  expect(Object.keys(files).sort()).toEqual(['.gitignore', 'README.md', 'package.json', 'src/pages/index.tscl', 'src/styles.css', 'vite.config.ts'])
  const pkg = JSON.parse(files['package.json']!)
  const clarus = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../clarusjs/package.json'), 'utf8'))
  expect(pkg).toMatchObject({ type: 'module', scripts: { dev: 'vite', build: 'vite build', preview: 'vite preview' } })
  expect(pkg.dependencies.clarusjs).toBe('^' + clarus.version)
  expect(pkg.devDependencies.vite).toMatch(/^\^\d+\.\d+\.\d+$/)
  expect(files['src/pages/index.tscl']).toBe("@import '../styles.css'\n" + app)
  expect(files['src/styles.css']).toBe(BASE_CSS)
})

test('code that imports the editor gets it (and the ProseMirror modules it imports) as dependencies', () => {
  const plain = JSON.parse(projectFiles(app, '')['package.json']!)
  expect(Object.keys(plain.dependencies)).toEqual(['clarusjs'])
  const withEditor = "<script>\n  import { editor } from '@clarusjs/editor'\n  import { toggleMark } from 'prosemirror-commands'\n</script>\n<div></div>\n"
  const deps = JSON.parse(projectFiles(withEditor, '')['package.json']!).dependencies
  expect(deps['@clarusjs/editor']).toMatch(/^\^\d+\.\d+\.\d+/)
  expect(deps['prosemirror-commands']).toMatch(/^\^\d/)
  expect(deps['prosemirror-inputrules']).toBeUndefined()
  // #1139: ProseMirror through @clarusjs/editor/pm needs the editor only
  const viaPm = "<script>\n  import { toggleMark } from '@clarusjs/editor/pm'\n</script>\n<div></div>\n"
  expect(JSON.parse(projectFiles(viaPm, '')['package.json']!).dependencies).toEqual({ clarusjs: expect.any(String), '@clarusjs/editor': deps['@clarusjs/editor'] })
  // A name the playground doesn't run never reaches package.json, nor does one at `latest`.
  const odd = "<script>\n  import { x } from 'prosemirror-evil'\n  import { y } from 'left-pad'\n  import { z } from 'prosemirror-model'\n</script>\n<div></div>\n"
  const oddDeps = JSON.parse(projectFiles(odd, '')['package.json']!).dependencies
  expect(Object.keys(oddDeps).sort()).toEqual(['clarusjs', 'prosemirror-model'])
  expect(Object.values(oddDeps)).not.toContain('latest')
})

test('the zip holds the files, byte for byte', () => {
  const files = { 'a.txt': 'hello\n', 'src/pages/index.tscl': app, 'ü.md': 'ünïcode ✓\n' }
  const dir = mkdtempSync(resolve(tmpdir(), 'clarusjs-zip-'))
  writeFileSync(resolve(dir, 'p.zip'), zip(files))
  const read = spawnSync('python3', ['-c', 'import json,sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(json.dumps({n: z.read(n).decode() for n in z.namelist()}))', resolve(dir, 'p.zip')], { encoding: 'utf8' })
  expect(read.stderr).toBe('')
  expect(JSON.parse(read.stdout)).toEqual(files)
})

test('the project builds with Vite as it stands', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarusjs-export-'))
  for (const [path, text] of Object.entries(projectFiles(app, BASE_CSS))) {
    mkdirSync(resolve(root, path, '..'), { recursive: true })
    writeFileSync(resolve(root, path), text)
  }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../../clarusjs'), resolve(root, 'node_modules/clarusjs'), 'junction')
  symlinkSync(resolve(import.meta.dirname, '../node_modules/vite'), resolve(root, 'node_modules/vite'), 'junction')
  await (await createBuilder({ root, configFile: resolve(root, 'vite.config.ts'), logLevel: 'silent' })).buildApp()
  const html = readFileSync(resolve(root, 'dist/client/index.html'), 'utf8')
  expect(html.replace(/<!--[^>]*-->/g, '')).toContain('>Clicked 0</button>')
  expect(html).toMatch(/<link rel="stylesheet" href="\/assets\/[^"]*\.css">/)
  expect(html).toMatch(/<script type="module"/) // the island
}, 120_000)

// #1391: other clarusjs versions: each archived docs version has its own playground, compiling with that version.
test('versions: this one first, then every archived version still served; each opens its own playground with the code', async () => {
  const { versions, versionHref } = await import('../src/repl/versions.ts')
  const clarus = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../clarusjs/package.json'), 'utf8'))
  const list = versions()
  expect(list[0]).toEqual({ key: '', label: `v${clarus.version.split('.').slice(0, 2).join('.')} (this one)` })
  expect(list.slice(1).map((v) => v.key)).toContain('0.26')
  expect(list.every((v) => v.key === '' || /^\d+\.\d+$/.test(v.key))).toBe(true)
  expect(versionHref('/', '0.26', 'abc')).toBe('/v0.26/repl/#abc')
  expect(versionHref('/clarusjs/', '0.21', 'abc')).toBe('/clarusjs/v0.21/repl/#abc')
  // An address with a doubled slash (clarusjs.com//evil.example/repl) stays on the site.
  expect(versionHref('//evil.example/', '0.26', 'abc')).toBe('/evil.example/v0.26/repl/#abc')
})
