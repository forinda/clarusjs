// Template errors: the compiler's, at their place; a syntax error is left to the content mapper when it's configured.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test, vi } from 'vitest'
import { loadCompiler } from '../src/compiler.ts'
import { diagnosticsFor, quickFixes } from '../src/plugin/diagnostics.ts'
import { Project } from '../src/project.ts'

async function setup(tsconfig?: object) {
  const root = mkdtempSync(resolve(tmpdir(), 'cl-ls-diag-'))
  mkdirSync(resolve(root, 'src'), { recursive: true })
  if (tsconfig) writeFileSync(resolve(root, 'tsconfig.json'), JSON.stringify(tsconfig))
  const project = new Project(root, await loadCompiler(root, false, () => {}))
  await project.load()
  return { project, file: resolve(root, 'src/a.tscl') }
}

test('a compiler rule is reported at its place, with the compiler\'s message', async () => {
  const { project, file } = await setup()
  const [d] = diagnosticsFor(project, file, '<form [engine]="f"></form>\n')
  expect(d).toMatchObject({ message: expect.stringMatching(/^\[engine\] needs a <script>/), source: 'clarusjs', range: { start: { line: 0, character: 6 } } })
})

test('a syntax error: reported without the mapper, left to it with one the editor says TypeScript 7 runs', async () => {
  const broken = '<p>\n  @if (x {\n'
  const plain = await setup()
  expect(diagnosticsFor(plain.project, plain.file, broken)).toHaveLength(1)
  const mapped = await setup({ contentMappers: [{ package: 'clarusjs', extensions: ['.tscl'] }] })
  // #879·3: the tsconfig names the mapper, but nothing says TypeScript 7 runs it (another editor, VS Code's own
  // TypeScript, an untrusted folder): the error is the server's
  expect(diagnosticsFor(mapped.project, mapped.file, broken)).toHaveLength(1)
  mapped.project.mapperServing = true
  expect(diagnosticsFor(mapped.project, mapped.file, broken)).toEqual([])
  // A compiler rule (not a syntax error) is still the server's with the mapper.
  expect(diagnosticsFor(mapped.project, mapped.file, '<form [engine]="f"></form>\n')).toHaveLength(1)
})

test('a correct template has none', async () => {
  const { project, file } = await setup()
  expect(diagnosticsFor(project, file, '<p>hello</p>\n')).toEqual([])
})

test('a compile error lint also reports (#810: one-root) is shown once, as lint\'s, with its other findings', async () => {
  const { project, file } = await setup()
  const found = diagnosticsFor(project, file, '<h2>a</h2>\n<p>b</p>\n')
  expect(found).toHaveLength(1)
  expect(found[0]).toMatchObject({ message: expect.stringMatching(/^a component has one root element/), severity: 1, source: 'clarusjs', code: 'one-root', range: { start: { line: 1, character: 0 } } })
  expect(diagnosticsFor(project, file, '<img src="/a.png" />\n<p>b</p>\n').map((d) => d.code)).toEqual(['img-alt', 'one-root'])
  expect(diagnosticsFor(project, file, '<p>x</p>\n<style>\n  p { color: red; }\n</style>\n')).toEqual([]) // a plain <style> is global, quietly
})

test('#304: lint findings are warnings at their place, tagged with their rule; an ignore comment skips one', async () => {
  const { project, file } = await setup()
  const found = diagnosticsFor(project, file, '<p>\n  <img src="/a.png" />\n</p>\n')
  expect(found).toEqual([{ range: { start: { line: 1, character: 2 }, end: { line: 1, character: 3 } }, message: expect.stringContaining('<img> without alt'), severity: 2, code: 'img-alt', codeDescription: { href: 'https://clarusjs.com/errors/CL0083' }, source: 'clarusjs' }])
  expect(diagnosticsFor(project, file, '{{-- clarusjs-ignore img-alt --}}\n<img src="/a.png" />\n')).toEqual([])
})

test('#304: a template that does not compile has its error only (no lint on top)', async () => {
  const { project, file } = await setup()
  expect(diagnosticsFor(project, file, '<div><form [engine]="f"></form>\n<img src="/a.png" /></div>\n')).toHaveLength(1)
})

test('a lint finding with a fix is a quick fix: one-root wraps the top level in a <div>', async () => {
  const { quickFixes } = await import('../src/plugin/diagnostics.ts')
  const { project, file } = await setup()
  const text = '<h1>a</h1>\n<p>b</p>\n'
  const [action, ...rest] = quickFixes(project, file, text, { start: { line: 1, character: 0 }, end: { line: 1, character: 0 } })
  expect(rest).toEqual([])
  expect(action).toMatchObject({ title: 'Fix one-root (clarusjs)', kind: 'quickfix' })
  const [edit] = Object.values(action!.edit!.changes!)[0]!
  expect(edit).toEqual({ range: { start: { line: 0, character: 0 }, end: { line: 1, character: 8 } }, newText: '<div>\n<h1>a</h1>\n<p>b</p>\n</div>' })
  expect(quickFixes(project, file, '<p>a</p>\n', { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } })).toEqual([])
})

test('components used by name (own, and from libraries via components.json) are components: [(value)] binds their model', async () => {
  const { project, file } = await setup()
  const root = resolve(file, '../..')
  mkdirSync(resolve(root, 'src/components'), { recursive: true })
  writeFileSync(resolve(root, 'src/components/text-field.tscl'), '<script lang="ts">\n  let value = defModel<string>(() => \'\')\n</script>\n<input [(value)]="value" />\n')
  mkdirSync(resolve(root, '.clarusjs'), { recursive: true })
  writeFileSync(resolve(root, '.clarusjs/components.json'), JSON.stringify({ dirs: ['src/components'], names: { 'ui-field': '@clarusjs/ui-primitives/field.tscl' } }))
  await project.load()
  const page = '<script lang="ts">\n  let name = state(\'\')\n  let email = state(\'\')\n</script>\n<div>\n  <text-field [(value)]="name" />\n  <ui-field [(value)]="email" />\n</div>\n'
  expect(diagnosticsFor(project, file, page).map((d) => d.message)).toEqual([])
  // An HTML element still can't: the rule stays for what really is one.
  expect(diagnosticsFor(project, file, '<script lang="ts">\n  let v = state(\'\')\n</script>\n<div [(value)]="v"></div>\n').map((d) => d.message)).toEqual([expect.stringMatching(/^\[\(value\)\] on <div>/)])
})

test('#847: a page\'s top-level @slot fill is its folder layout\'s: no error; with no layout around it, still one', async () => {
  const { project } = await setup()
  const docs = resolve(project.root, 'src/pages/docs')
  mkdirSync(docs, { recursive: true })
  writeFileSync(resolve(docs, '+layout.tscl'), '<main>\n  <slot />\n  <aside><slot name="aside" /></aside>\n</main>\n')
  const fill = '<p>hello</p>\n@slot(\'aside\') {\n  <p>more</p>\n}\n'
  expect(diagnosticsFor(project, resolve(docs, 'page.tscl'), fill)).toEqual([])
  // A monorepo opened at its root: the app is the folder above src/pages.
  const app = resolve(project.root, 'packages/site/src/pages')
  mkdirSync(app, { recursive: true })
  writeFileSync(resolve(app, '+layout.tscl'), '<main>\n  <slot />\n  <slot name="aside" />\n</main>\n')
  expect(diagnosticsFor(project, resolve(app, 'page.tscl'), fill)).toEqual([])
  // A page with no layout, and a component (not a page): the fill has no component to go to.
  const unwrapped = { message: expect.stringMatching(/^@slot only works directly inside a component tag/), severity: 1 }
  expect(diagnosticsFor(project, resolve(project.root, 'src/pages/page.tscl'), fill)).toEqual([expect.objectContaining(unwrapped)])
  expect(diagnosticsFor(project, resolve(project.root, 'src/a.tscl'), `<div>\n${fill}</div>\n`)).toEqual([expect.objectContaining({ ...unwrapped, range: expect.objectContaining({ start: { line: 2, character: 0 } }) })])
  // @layout none: the page has no layout, so its fill has none either.
  expect(diagnosticsFor(project, resolve(docs, 'bare.tscl'), `@layout none\n${fill}`)).toEqual([expect.objectContaining(unwrapped)])
})

test('#1746: a folder layout\'s own @slot fills go to the layouts around it: a slot none has is reported, one they have isn\'t', async () => {
  const { project } = await setup()
  const docs = resolve(project.root, 'src/pages/docs')
  mkdirSync(docs, { recursive: true })
  writeFileSync(resolve(project.root, 'src/pages/+layout.tscl'), '<main>\n  <slot />\n  <aside><slot name="aside" /></aside>\n</main>\n')
  const layout = resolve(docs, '+layout.tscl')
  const fill = (name: string) => `<section><slot /></section>\n@slot('${name}') {\n  <p>docs nav</p>\n}\n`
  writeFileSync(layout, fill('aside')) // saved; the editor checks the open text
  expect(diagnosticsFor(project, layout, fill('aside'))).toEqual([])
  expect(diagnosticsFor(project, layout, fill('asid'))).toEqual([expect.objectContaining({
    message: expect.stringMatching(/^no layout around this layout has a slot "asid": did you mean "aside"\?/),
    severity: 1,
    range: expect.objectContaining({ start: { line: 1, character: 0 } }),
  })])
})

test('#1746 review: a folder layout\'s fill is checked against the open text of the layouts around it, saved or not', async () => {
  const { project } = await setup()
  const docs = resolve(project.root, 'src/pages/docs')
  mkdirSync(docs, { recursive: true })
  const parent = resolve(project.root, 'src/pages/+layout.tscl')
  writeFileSync(parent, '<main>\n  <slot />\n  <aside><slot name="aside" /></aside>\n</main>\n')
  project.update(parent, '<main>\n  <slot />\n  <nav><slot name="navigation" /></nav>\n</main>\n') // renamed, not saved
  const layout = resolve(docs, '+layout.tscl')
  const text = `<section><slot /></section>\n@slot('navigation') {\n  <p>docs nav</p>\n}\n`
  writeFileSync(layout, text)
  expect(diagnosticsFor(project, layout, text)).toEqual([])
})

test('#1746 review: with layouts set in the Vite config (which the editor doesn\'t read), an unknown fill isn\'t reported', async () => {
  const { project } = await setup()
  const docs = resolve(project.root, 'src/pages/docs')
  mkdirSync(docs, { recursive: true })
  writeFileSync(resolve(project.root, 'vite.config.ts'), "import { clarusjs } from 'clarusjs/vite'\nexport default { plugins: [clarusjs({ layouts: { '/': 'src/shell.tscl' } })] }\n")
  writeFileSync(resolve(project.root, 'src/pages/+layout.tscl'), '<main>\n  <slot />\n</main>\n')
  const layout = resolve(docs, '+layout.tscl')
  const text = `<section><slot /></section>\n@slot('aside') {\n  <p>docs nav</p>\n}\n`
  writeFileSync(layout, text)
  expect(diagnosticsFor(project, layout, text)).toEqual([])
})

test('#877: lint runs once per text, not again for each code action request on the same text', async () => {
  const { project, file } = await setup()
  const spy = vi.spyOn(project.compiler, 'lint')
  const runs = () => spy.mock.calls.length
  const text = '<img src="/a.png" />\n<p>b</p>\n'
  diagnosticsFor(project, file, text)
  for (let i = 0; i < 5; i++) quickFixes(project, file, text, { start: { line: 0, character: i }, end: { line: 0, character: i } })
  expect(runs()).toBe(1)
  diagnosticsFor(project, file, `${text}<p>c</p>\n`)
  expect(runs()).toBe(2)
})

test('#877 review: a removed file\'s lint findings are dropped with it', async () => {
  const { project, file } = await setup()
  const spy = vi.spyOn(project.compiler, 'lint')
  const text = '<img src="/a.png" />\n'
  diagnosticsFor(project, file, text)
  project.remove(file)
  diagnosticsFor(project, file, text)
  expect(spy.mock.calls.length).toBe(2)
})
