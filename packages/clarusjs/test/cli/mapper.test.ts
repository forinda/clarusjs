// The TypeScript 7.1 content mapper (`clarusjs mapper`): .tscl → TypeScript with a span map, template errors as
// mapper diagnostics, the JSON-RPC protocol over stdio, and a real `tsc --runExternalCode` run on a small project.
import { spawn, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { expect, test } from 'vitest'
import { transform } from '../../src/cli/mapper.ts'

const pkg = resolve(import.meta.dirname, '../..')
const cli = resolve(pkg, 'src/cli/index.ts')

test('transform: TypeScript text, verbatim spans that match the template, component imports to the .tscl file', () => {
  const content = "@import card from './card.tscl'\n@input count: number\n<script>\n  let n = state(count)\n</script>\n<card [title]=\"'x'\" />\n<p>{{ n.toFixed(1) }}</p>\n"
  const out = transform({ fileName: '/app/src/pages/index.tscl', content })
  expect(out.extension).toBe('.ts')
  expect(out.diagnostics).toEqual([])
  expect(out.text).toContain(`from "./card.tscl"`) // the compiler hands ./card.tscl to the mapper too
  expect(out.text).not.toContain('card.tscl.ts')
  let end = 0
  for (const [vStart, vLength, oStart, oLength, kind] of out.mappings) {
    expect(vStart).toBeGreaterThanOrEqual(end) // ordered and disjoint in the virtual text
    end = vStart + vLength
    expect(oStart + oLength).toBeLessThanOrEqual(content.length)
    if (kind === 0) expect(out.text.slice(vStart, vStart + vLength)).toBe(content.slice(oStart, oStart + oLength))
    else expect(kind).toBe(1)
  }
  const at = (text: string) => out.mappings.find(([v, l, , , k]) => k === 0 && out.text.slice(v, v + l) === text)
  expect(at('n.toFixed(1)')?.[2]).toBe(content.indexOf('n.toFixed(1)'))
})

test('transform: a template error is a mapper diagnostic at its place, and the file is still a module', () => {
  const content = '<p>\n  @if (x {\n</p>\n'
  const out = transform({ fileName: '/app/src/a.tscl', content })
  expect(out.diagnostics).toHaveLength(1)
  const d = out.diagnostics[0]!
  expect(d.messageText).not.toMatch(/^\/app/) // the position is the diagnostic's, not part of its message
  expect(d.start).toBeGreaterThan(content.indexOf('@if') - 1)
  expect(out.text).toContain('export')
})

test('transform: a stand-in for a whole construct maps to all of it, with no language features (errors only)', () => {
  const content = "@import card from './card.tscl'\n<card [(open)]=\"shown\" />\n"
  const out = transform({ fileName: '/app/src/pages/index.tscl', content })
  const atoms = out.mappings.filter(([, , , , kind]) => kind === 1)
  const of = (name: string) => atoms.find(([v, l]) => out.text.slice(v, v + l) === name)
  // The component's props object stands for the tag; the model check for the binding's name.
  expect(of('__cl_p')?.slice(2)).toEqual([content.indexOf('<card'), '<card'.length, 1, 0])
  expect(of('__cl_m')?.slice(2)).toEqual([content.indexOf('[(open)]'), '[(open)]'.length, 1, 0])
  // Verbatim copies keep every feature (no sixth value).
  expect(out.mappings.filter(([, , , , kind]) => kind === 0).every((m) => m.length === 5)).toBe(true)
})

test('transform: a template that doesn\'t parse still gives TypeScript for the rest, with the errors as diagnostics', () => {
  const tsc = resolve(pkg, 'node_modules/typescript/bin/tsc')
  // TypeScript for the virtual text: does it hold the template's expressions, type-checked?
  const typeErrors = (text: string) => {
    const dir = mkdtempSync(resolve(tmpdir(), 'cl-tolerant-'))
    writeFileSync(resolve(dir, 'a.ts'), text)
    const run = spawnSync(process.execPath, [tsc, '--noEmit', '--strict', '--lib', 'es2023,dom', '--types', '', resolve(dir, 'a.ts')], { cwd: dir, encoding: 'utf8' })
    return run.stdout.match(/TS\d+/g) ?? []
  }
  const cases = [
    // Unclosed at the end (an @if block, a <div>) while typing the next line.
    "@input user: { name: string }\n<div>\n  @if (user) {\n    <p>{{ user.nope }}</p>\n",
    // A broken line in the middle: the rest of the file still counts.
    "@input user: { name: string }\n<p>ok</p>\n@if (user {\n<p>{{ user.nope }}</p>\n",
    // An unclosed hole at the end.
    "@input user: { name: string }\n<p>{{ user.nope }}</p>\n<p>{{ user.name",
  ]
  for (const content of cases) {
    const out = transform({ fileName: '/app/src/a.tscl', content })
    expect(out.diagnostics, content).toHaveLength(1) // still reported: the first error (later ones may come from the repairs)
    const span = out.mappings.find(([v, l, , , k]) => k === 0 && out.text.slice(v, v + l) === 'user.nope')
    expect(span?.[2], content).toBe(content.indexOf('user.nope')) // the expression is there, where it was written
    expect(typeErrors(out.text), content).toContain('TS2339') // and checked: `nope` isn't on user
    for (const [, , s, l] of out.mappings) expect(s + l).toBeLessThanOrEqual(content.length) // nothing maps past the file
  }
}, 60_000)

/** One framed JSON-RPC exchange with a `clarusjs mapper` process. */
async function exchange(requests: object[]): Promise<{ id: number; result?: any; error?: any }[]> {
  const child = spawn(process.execPath, ['--experimental-strip-types', cli, 'mapper'], { cwd: pkg }) // Node 22.12–22.17 need the flag
  const responses: any[] = []
  let pending = Buffer.alloc(0)
  const done = new Promise<void>((resolve) => child.stdout.on('data', (chunk: Buffer) => {
    pending = Buffer.concat([pending, chunk])
    for (;;) {
      const headerEnd = pending.indexOf('\r\n\r\n')
      if (headerEnd === -1) break
      const length = Number(/Content-Length: (\d+)/.exec(pending.subarray(0, headerEnd).toString())![1])
      if (pending.length < headerEnd + 4 + length) break
      responses.push(JSON.parse(pending.subarray(headerEnd + 4, headerEnd + 4 + length).toString()))
      pending = pending.subarray(headerEnd + 4 + length)
    }
    if (responses.length === requests.length) resolve()
  }))
  for (const r of requests) {
    const body = Buffer.from(JSON.stringify({ jsonrpc: '2.0', ...r }))
    child.stdin.write(`Content-Length: ${body.length}\r\n\r\n`)
    child.stdin.write(body)
  }
  await done
  child.stdin.end()
  return responses
}

test('protocol: initialize, openProject, transform and closeProject over framed stdio', async () => {
  const [init, open, out, close, unknown] = await exchange([
    { id: 1, method: 'initialize', params: { positionEncodings: ['utf-8', 'utf-16'] } },
    { id: 2, method: 'openProject', params: { configFileName: '/app/tsconfig.json', projectHandle: 'p' } },
    { id: 3, method: 'transform', params: { fileName: '/app/src/a.tscl', content: '<p>{{ 1 }}</p>\n', projectHandle: 'p' } },
    { id: 4, method: 'closeProject', params: { projectHandle: 'p' } },
    { id: 5, method: 'nope', params: {} },
  ])
  expect(init!.result).toEqual({ positionEncoding: 'utf-16', diagnosticSource: 'clarus' })
  expect(open!.result).toEqual({})
  expect(out!.result.extension).toBe('.ts')
  expect(close!.result).toBe(null)
  expect(unknown!.error.code).toBe(-32601)
})

test('the package declares the mapper for TypeScript: `contentMappers: [{ package: "clarusjs" }]`', () => {
  const json = JSON.parse(readFileSync(resolve(pkg, 'package.json'), 'utf8'))
  expect(json.typescript.contentMapper.exec).toEqual(['node', './dist/cli/index.js', 'mapper'])
})

test('tsc 7.1 with the mapper reports template type errors at their .tscl place, and template syntax errors', () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'cl-mapper-'))
  cpSync(resolve(pkg, 'test/fixtures/mapper-app'), dir, { recursive: true })
  // A stand-in for the installed package, running the mapper from source.
  mkdirSync(resolve(dir, 'node_modules/clarusjs'), { recursive: true })
  writeFileSync(resolve(dir, 'node_modules/clarusjs/package.json'), JSON.stringify({ name: 'clarusjs', typescript: { contentMapper: { exec: [process.execPath, '--experimental-strip-types', cli, 'mapper'] } } }))
  const tsc = () => spawnSync(process.execPath, [resolve(pkg, 'node_modules/typescript-beta/bin/tsc'), '-p', '.', '--runExternalCode', '--pretty', 'false'], { cwd: dir, encoding: 'utf8' })
    .stdout.trim().split('\n').map((l) => l.replace(/: error (\w+):.*/, ' $1'))
  expect(tsc()).toEqual([
    'src/card.tscl(3,14) TS2339', // {{ title.nope }}
    'src/guards.tscl(4,6) TS2304', // once, where the @if is written; picked is narrowed inside its handler
    'src/missing.tscl(2,1) TS2741', // <card />: title is missing
    'src/page.tscl(2,8) TS2322', // <card [title]="1" />: a number for a string input
  ])
  // The missing prop is underlined on the whole tag name.
  const pretty = spawnSync(process.execPath, [resolve(pkg, 'node_modules/typescript-beta/bin/tsc'), '-p', '.', '--runExternalCode', '--pretty', 'true'], { cwd: dir, encoding: 'utf8' }).stdout.replace(/\x1b\[[0-9;]*m/g, '')
  const lines = pretty.split('\n')
  const at = lines.findIndex((l) => l.includes('missing.tscl:2:1'))
  expect(lines.slice(at).find((l) => l.includes('~'))?.trim()).toBe('~~~~~')
  // A template that doesn't parse is a syntax error: tsc reports it (and, as for any syntax error, stops there).
  writeFileSync(resolve(dir, 'src/broken.tscl'), '<p>ok</p>\n@if (true {\n')
  expect(tsc()).toEqual(['src/broken.tscl(2,5) clarus1'])
}, 60_000) // three tsc runs; slow while every package's tests run

test('#458 transform: a component used by name is imported relative to the file, as the build imports it', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'cl-map-auto-'))
  writeFileSync(resolve(root, 'package.json'), '{}')
  mkdirSync(resolve(root, 'src/components/forms'), { recursive: true })
  mkdirSync(resolve(root, 'src/pages/admin'), { recursive: true })
  writeFileSync(resolve(root, 'src/components/forms/text-field.tscl'), '@input label: string\n<b>{{ label }}</b>\n')
  const out = transform({ fileName: resolve(root, 'src/pages/admin/users.tscl'), content: `<text-field [label]="'x'" />\n` })
  expect(out.diagnostics).toEqual([])
  expect(out.text).toContain('from "../../components/forms/text-field.tscl"')
})

test('transform: a library component used by name (from .clarusjs/components.json) is imported by its package path', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'cl-map-lib-'))
  writeFileSync(resolve(root, 'package.json'), '{}')
  mkdirSync(resolve(root, 'src/pages'), { recursive: true })
  mkdirSync(resolve(root, '.clarusjs'), { recursive: true })
  writeFileSync(resolve(root, '.clarusjs/components.json'), JSON.stringify({ names: { 'acme-dialog': '@acme/ui/dialog.tscl' } }))
  const out = transform({ fileName: resolve(root, 'src/pages/index.tscl'), content: '<acme-dialog />\n' })
  expect(out.text).toContain('from "@acme/ui/dialog.tscl"')
})

test('#879·5: before any run writes .clarusjs/components.json, a dependency\'s library component is imported by its package path', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'cl-map-fresh-'))
  const files: Record<string, string> = {
    'package.json': JSON.stringify({ dependencies: { '@acme/ui': '1' } }),
    'node_modules/@acme/ui/package.json': JSON.stringify({ name: '@acme/ui', exports: { './*': './src/*' }, clarusjs: { components: './src', prefix: 'acme' } }),
    'node_modules/@acme/ui/src/dialog.tscl': '<dialog />\n',
    'src/pages/index.tscl': '<acme-dialog />\n',
  }
  for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(resolve(root, path)), { recursive: true }); writeFileSync(resolve(root, path), text) }
  const out = transform({ fileName: resolve(root, 'src/pages/index.tscl'), content: files['src/pages/index.tscl']! })
  expect(out.text).toContain('from "@acme/ui/dialog.tscl"')
})

test('#review: a library name an app component shadowed comes back once that component is gone (no run in between)', async () => {
  const { componentNames } = await import('../../src/vite/libraries.ts')
  const root = mkdtempSync(resolve(tmpdir(), 'cl-map-shadow-'))
  const files: Record<string, string> = {
    'package.json': '{}',
    'node_modules/@acme/ui/package.json': JSON.stringify({ name: '@acme/ui', exports: { './*': './src/*' }, clarusjs: { components: './src', prefix: 'acme' } }),
    'node_modules/@acme/ui/src/dialog.tscl': '<dialog />\n',
    'src/components/acme-dialog.tscl': '<div />\n',
  }
  for (const [file, text] of Object.entries(files)) { mkdirSync(dirname(resolve(root, file)), { recursive: true }); writeFileSync(resolve(root, file), text) }
  componentNames(root, { libraries: ['@acme/ui'] })
  const page = resolve(root, 'src/pages/index.tscl')
  expect(transform({ fileName: page, content: '<acme-dialog />\n' }).text).toContain('from "../components/acme-dialog.tscl"')
  rmSync(resolve(root, 'src/components/acme-dialog.tscl'))
  expect(transform({ fileName: page, content: '<acme-dialog />\n' }).text).toContain('from "@acme/ui/dialog.tscl"')
})

test('#review: transform names the app\'s components from the folders the config lists (written to components.json)', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'cl-map-dirs-'))
  writeFileSync(resolve(root, 'package.json'), '{}')
  for (const dir of ['src/pages', 'src/components', 'src/widgets', '.clarusjs']) mkdirSync(resolve(root, dir), { recursive: true })
  writeFileSync(resolve(root, 'src/components/acme-dialog.tscl'), '<div />\n') // not in the configured folders
  writeFileSync(resolve(root, 'src/widgets/user-card.tscl'), '<div />\n')
  writeFileSync(resolve(root, '.clarusjs/components.json'), JSON.stringify({ dirs: ['src/widgets'], names: { 'acme-dialog': '@acme/ui/dialog.tscl' } }))
  const out = transform({ fileName: resolve(root, 'src/pages/index.tscl'), content: '<acme-dialog /><user-card />\n' })
  expect(out.text).toContain('from "@acme/ui/dialog.tscl"')
  expect(out.text).toContain('from "../widgets/user-card.tscl"')
})

test('#847 transform: a page\'s top-level @slot fills are its folder layout\'s, imported relative to the page', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'cl-map-layout-'))
  writeFileSync(resolve(root, 'package.json'), '{}')
  mkdirSync(resolve(root, 'src/pages/docs'), { recursive: true })
  writeFileSync(resolve(root, 'src/pages/+layout.tscl'), '<main><slot /></main>\n')
  writeFileSync(resolve(root, 'src/pages/docs/+layout.tscl'), '<div><slot /><slot name="aside" /></div>\n')
  const content = "<p>hi</p>\n@slot('aside') {\n  <p>more</p>\n}\n"
  const out = transform({ fileName: resolve(root, 'src/pages/docs/page.tscl'), content })
  expect(out.diagnostics).toEqual([])
  expect(out.text).toMatch(/import type \{ Slots as \w+ \} from "\.\/\+layout\.tscl"/) // the innermost layout
  expect(out.text).toContain('__cl_fill<')
  // @layout none: no layout, so nothing types the fill.
  expect(transform({ fileName: resolve(root, 'src/pages/docs/page.tscl'), content: `@layout none\n${content}` }).text).not.toContain('+layout.tscl')
})

test('#847 tsc 7.1 with the mapper: a page\'s fill for its folder layout\'s slot is clean, one for a slot it lacks is an error', () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'cl-mapper-layout-'))
  writeFileSync(resolve(dir, 'tsconfig.json'), readFileSync(resolve(pkg, 'test/fixtures/mapper-app/tsconfig.json')))
  writeFileSync(resolve(dir, 'package.json'), '{}')
  mkdirSync(resolve(dir, 'node_modules/clarusjs'), { recursive: true })
  writeFileSync(resolve(dir, 'node_modules/clarusjs/package.json'), JSON.stringify({ name: 'clarusjs', typescript: { contentMapper: { exec: [process.execPath, '--experimental-strip-types', cli, 'mapper'] } } }))
  mkdirSync(resolve(dir, 'src/pages/docs'), { recursive: true })
  writeFileSync(resolve(dir, 'src/pages/docs/+layout.tscl'), '<div>\n  <slot />\n  <slot name="aside" />\n</div>\n')
  writeFileSync(resolve(dir, 'src/pages/docs/good.tscl'), "<p>hi</p>\n@slot('aside') {\n  <p>more</p>\n}\n")
  writeFileSync(resolve(dir, 'src/pages/docs/bad.tscl'), "<p>hi</p>\n@slot('nope') {\n  <p>more</p>\n}\n")
  const out = spawnSync(process.execPath, [resolve(pkg, 'node_modules/typescript-beta/bin/tsc'), '-p', '.', '--runExternalCode', '--pretty', 'false'], { cwd: dir, encoding: 'utf8' }).stdout.trim()
  expect(out.split('\n').map((l) => l.replace(/: error (\w+):.*/, ' $1'))).toEqual([expect.stringMatching(/^src\/pages\/docs\/bad\.tscl\(2,7\) TS\d+$/)])
}, 30_000)

test('1.0: `mapper` is hidden from --help (TypeScript starts it, people don\'t); it still runs', async () => {
  const { spawnSync } = await import('node:child_process')
  const cli = (await import('node:path')).resolve(import.meta.dirname, '../../src/cli/index.ts')
  const help = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, '--help'], { encoding: 'utf8' })
  expect(help.stdout).toContain('check')
  expect(help.stdout).not.toMatch(/^\s+mapper\b/m)
  const own = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, 'mapper', '--help'], { encoding: 'utf8' })
  expect(own.status).toBe(0)
})

test('#878 P4: an input\'s local (const { heading } = …) has no rename at its declaration (the key unmapped, the pattern\'s variable hover-only): the language server renames the prop', () => {
  for (const content of ['@input heading: string\n<p>{{ heading }}</p>\n', '<script lang="ts">\n  const { title } = defProps<{ title: string }>()\n</script>\n<p>{{ title }}</p>\n']) {
    const name = content.includes('heading') ? 'heading' : 'title'
    const out = transform({ fileName: '/app/src/components/box.tscl', content })
    const line = (re: RegExp) => { const m = re.exec(out.text)!; return [m.index, m.index + m[0].length] }
    const within = ([a, b]: number[]) => out.mappings.filter((m) => m[0] >= a! && m[0] + m[1] <= b!)
    // the Inputs member stays exact: it hovers, at the declaration
    expect(within(line(new RegExp(`\\n  ${name}: string\\n`))).some((m) => m[4] === 0)).toBe(true)
    // the local: its key unmapped; where a pattern names it, an atom that only hovers (1). No rename edit lands there.
    const local = within(line(new RegExp(`const \\{ ${name}[^}]*\\} = __cl_props`)))
    expect(local.map((m) => [m[4], m[5]])).toEqual(name === 'title' ? [[1, 1]] : [])
  }
})
