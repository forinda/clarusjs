// Review of #670 (second round): one test per finding.
import { expect, test } from 'vitest'
import { compile, parse } from '../../src/compiler/index.ts'
import { stripTypes } from '../../src/compiler/strip-types.ts'
import { scriptAnnotations } from '../../src/compiler/script.ts'
import { generateTs } from '../../src/check/generate.ts'

const annotate = (code: string) => {
  let out = code
  for (const e of [...scriptAnnotations(code)].reverse()) out = out.slice(0, e.at) + e.text + out.slice(e.at)
  return out
}
const error = (src: string) => { try { compile(src, { file: 'a.tscl', target: 'client' }); return 'compiled' } catch (e) { return (e as Error).message } }

test('an emoji before a typed declaration: the checker restores the TypeScript at the right place (UTF-16)', () => {
  const src = '<script lang="ts">\n  const icon = "😀"; let count: number = 1\n</script>\n<p>{{ icon }}{{ count }}</p>\n'
  expect(generateTs(src, '/app/a.tscl').code).toContain('const icon = "😀"; let count: number = 1')
})

test('props<T>() with a generic local interface is a located error (its members would name T)', () => {
  expect(error('<script lang="ts">\n  interface Box<T> { value: T }\n  const props = defProps<Box<string>>()\n</script>\n<p></p>')).toMatch(/a\.tscl:3:\d+ .*generic/)
})

test('an optional prop without a default stays optional (a parent may leave it out)', () => {
  const p = parse('<script lang="ts">\n  const props = defProps<{ label?: string; name: string }>()\n</script>\n<p></p>', 'a.tscl')
  expect(p.inputs.map((i) => [i.name, i.optional ?? false])).toEqual([['label', true], ['name', false]])
  expect(generateTs('<script lang="ts">\n  const props = defProps<{ label?: string; name: string }>()\n</script>\n<p>{{ props.name }}</p>\n', '/app/a.tscl').code).toMatch(/label\?: string\n\s+name: string/)
})

test('a <script server lang="ts">\'s type imports and types reach the checker', () => {
  const code = generateTs("<script server lang=\"ts\">\n  import type { Item } from './types.ts'\n  interface Row { item: Item }\n  const rows: Row[] = []\n</script>\n<p></p>\n", '/app/a.tscl').code
  expect(code).toContain("import type { Item } from './types.ts'")
  expect(code).toContain('interface Row { item: Item }')
})

test('a callback passed to a parameter JSDoc types keeps its contextual type (no fallback any)', () => {
  const out = annotate('/** @param {(n: number) => void} cb */\nfunction run(cb) { cb(1) }\nrun(n => n.missing)')
  expect(out).toContain('run(n => n.missing)')
})

test('context() takes an imported key (or a member of one): a key declared in the script is a located error', () => {
  expect(error("<script lang=\"ts\">\n  const localKey = { name: 'x', public: true }\n  const v = defContext(localKey)\n</script>\n<p></p>")).toMatch(/a\.tscl:3:\d+ defContext\(localKey\).*imported/)
  expect(error("<script lang=\"ts\">\n  import * as keys from './keys.ts'\n  const v = defContext(keys.themeKey)\n</script>\n<p></p>")).toBe('compiled')
})

test('export { type A } and import { type A, b }: type specifiers go with their commas, the rest stays valid JavaScript', () => {
  const js = (ts: string) => stripTypes(ts).code
  expect(js("import { type A, b } from './b'\n").replace(/\s+/g, ' ').trim()).toBe("import { b } from './b'")
  expect(js("import { type A, type B, c, type D } from './b'\n").replace(/\s+/g, ' ').trim()).toBe("import { c } from './b'")
  expect(js("type A = 1\nconst a = 1\nexport { type A, a }\n").replace(/\s+/g, ' ').trim()).toBe('const a = 1 export { a }')
  for (const ts of ["import { type A, b } from './b'\n", "type A = 1\ntype B = 2\nconst a = 1\nexport { type A, a, type B }\n"]) expect(js(ts)).toHaveLength(ts.length)
})

test('review (#670): context(keys[which]) with a computed key is a located error; a literal member is fine', () => {
  expect(error("<script lang=\"ts\">\n  import * as keys from './keys.ts'\n  const which = 'themeKey'\n  const theme = defContext(keys[which], () => 'light')\n</script>\n<p></p>")).toMatch(/a\.tscl:4:\d+ defContext\(keys\[which\]\).*imported/)
  expect(error("<script lang=\"ts\">\n  import * as keys from './keys.ts'\n  const theme = defContext(keys['themeKey'], () => 'light')\n</script>\n<p></p>")).toBe('compiled')
})

test('review (#670): a comment between a type specifier and its comma doesn\'t leave the comma behind', () => {
  const js = (ts: string) => stripTypes(ts).code
  for (const [ts, want] of [
    ["import { type A /* note */, b } from './b'\n", "import { b } from './b'"],
    ["import { b, /* x */ type A } from './b'\n", "import { b } from './b'"],
    ["import { b, // x\n  type A } from './b'\n", "import { b } from './b'"],
  ] as const) {
    const out = js(ts)
    expect(out).toHaveLength(ts.length)
    expect(out.replace(/\/\*.*?\*\/|\/\/[^\n]*/g, '').replace(/\s+/g, ' ').trim()).toBe(want)
  }
})

test('review (#670): consent can\'t be forged by providing a context named like its marker', async () => {
  const { importCode } = await import('../helpers.ts')
  const keys = 'export const privateKey = { name: "session" }\nexport const forger = { name: "__cl_public:session", public: true }\nexport const publicKey = { name: "session", public: true }\n'
  const deps = { './keys.ts': keys }
  const reader = compile('<script lang="ts">\n  import { publicKey } from \'./keys.ts\'\n  const s = defContext(publicKey, () => \'none\')\n  let n = state(0)\n</script>\n<p>{{ s }} {{ n }}</p>\n', { file: 'reader.tscl', target: 'server', clientUrl: '/r.js' }).code
  const provider = compile('@import reader from \'./reader.tscl\'\n<script lang="ts">\n  import { privateKey, forger } from \'./keys.ts\'\n  provide(privateKey, \'secret\')\n  provide(forger, true)\n  let m = state(0)\n</script>\n<reader />\n', { file: 'page.tscl', target: 'server', clientUrl: '/p.js' }).code
  await expect((async () => (await importCode(provider, 'cx-forge', { ...deps, './reader.tscl': reader })).render({}))()).rejects.toThrow(/isn't public/)
})

test('review (#670): contextKey() treats only public: true as public', async () => {
  const { contextKey } = await import('../../src/runtime/context.ts')
  expect(contextKey('a', { public: true } as never).public).toBe(true)
  expect((contextKey as (n: string, o: unknown) => { public?: true })('a', { public: 'false' }).public).toBeUndefined()
  expect((contextKey as (n: string, o: unknown) => { public?: true })('a', { public: 1 }).public).toBeUndefined()
})

test('review (#670): a <script server> can provide: a session stays on the server, the provider stays static', async () => {
  const { importCode } = await import('../helpers.ts')
  const keys = { './keys.ts': 'export const sessionKey = { name: "session" }\n' }
  const reader = compile("<script lang=\"ts\">\n  import { sessionKey } from './keys.ts'\n  const s = defContext(sessionKey, () => ({ name: 'guest' }))\n</script>\n<p>{{ s.name }}</p>\n", { file: 'reader.tscl', target: 'server' }).code
  const section = "@import reader from './reader.tscl'\n<script server lang=\"ts\">\n  import { sessionKey } from './keys.ts'\n  const user = await Promise.resolve({ name: 'Ada', token: 'secret' })\n  provide(sessionKey, user)\n</script>\n<section><reader /></section>\n"
  expect(compile(section, { file: 'sec.tscl', target: 'client' }).code.trim()).toBe('export {}') // nothing of it ships
  const html = await (await importCode(compile(section, { file: 'sec.tscl', target: 'server' }).code, 'srv-provide', { ...keys, './reader.tscl': reader })).render({})
  expect(html).toMatch(/<p[^>]*>Ada<\/p>/)
  expect(html).not.toContain('secret')
})

test('review (#670): the checker file parses with import { type A, b } and export interface in a script', async () => {
  const ts = (await import('typescript6')).default
  const code = generateTs("<script lang=\"ts\">\n  import { type A, b } from './b.ts'\n  export interface User { name: string }\n  let n = state(b)\n</script>\n<p>{{ n }}</p>\n", '/app/a.tscl').code
  const file = ts.createSourceFile('a.ts', code, ts.ScriptTarget.Latest, true)
  expect((file as unknown as { parseDiagnostics: { messageText: string }[] }).parseDiagnostics.map((d) => d.messageText)).toEqual([])
})

test('review (#670): a factory default written in TypeScript (1 as number) compiles', () => {
  expect(error('<script lang="ts">\n  const props = defProps<{ size?: number }>(() => ({ size: 1 as number }))\n  let open = defModel<boolean>(() => false as boolean)\n</script>\n<p>{{ props.size }} {{ open }}</p>')).toBe('compiled')
})

test('review (#670): an imports-only script with template event handlers is an island; a doc comment alone is no code', () => {
  const client = (src: string) => compile(src, { file: 'a.tscl', target: 'client' }).code
  expect(client("<script lang=\"ts\">\n  import { handle } from './h.ts'\n</script>\n<button (click)=\"handle()\">x</button>\n")).toContain('export { __cl_attach as attach }')
  expect(client("<script lang=\"ts\">\n  /** Item documentation */\n  interface Item { id: number }\n  const props = defProps<{ item: Item }>()\n</script>\n<p>{{ props.item.id }}</p>\n").trim()).toBe('export {}')
})
