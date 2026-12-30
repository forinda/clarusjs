// #2076: every error clarusjs throws has a stable code (CL0001…), and every code has an explanation, errors/CL….md,
// shipped in the package for `clarusjs explain CL…` and rendered on the docs site. Each page's wrong example fails with
// exactly its code and its right example compiles, so the explanations can't drift from the compiler.
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { CODES } from '../../src/compiler/codes.ts'
import { ClarusError, compile, parse } from '../../src/compiler/index.ts'
import { lint } from '../../src/compiler/lint.ts'

const pkg = resolve(import.meta.dirname, '../..')
const errors = resolve(pkg, 'errors')
const codes = Object.keys(CODES)
const pages = readdirSync(errors).filter((f) => /^CL\d{4}\.md$/.test(f)).map((f) => f.slice(0, -3))
// The files whose every error has a code, phase by phase (#2076): the parser first.
const COVERED = ['src/compiler/parse.ts', 'src/compiler/ir.ts', 'src/compiler/index.ts', 'src/compiler/icon.ts', 'src/compiler/emit-fill.ts', 'src/compiler/components.ts']

/** A page's frontmatter and its two examples (the first ```tscl block under ## Wrong, and under ## Right). */
function page(code: string) {
  const text = readFileSync(resolve(errors, `${code}.md`), 'utf8')
  const front = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? ''
  const field = (name: string) => { const v = new RegExp(`^${name}: (.+)$`, 'm').exec(front)?.[1]; return v?.startsWith('"') ? JSON.parse(v) as string : v } // a JSON string is YAML
  const example = (heading: string) => new RegExp(`^## ${heading}\\n[\\s\\S]*?\`\`\`tscl[^\\n]*\\n([\\s\\S]*?)\`\`\``, 'm').exec(text)?.[1]
  const options = field('options') // compile options the example needs, as JSON (a layout's, rendering in the browser)
  return { text, title: field('title'), description: field('description'), file: field('file') ?? 'src/components/demo-card.tscl', options: options ? JSON.parse(options) as object : {}, wrong: example('Wrong'), right: example('Right') }
}
// The icon sets a page's examples can use: lucide, with three icons (as installed with @iconify-json/lucide)
const ICONS: Record<string, string> = { rocket: '<path d="M5 5h14v14H5z"/>', house: '<path d="M3 10l9-7 9 7v11H3z"/>', users: '<circle cx="12" cy="8" r="4"/>' }
const icon = (id: string) => {
  const [set, name] = id.split(':') as [string, string]
  if (set !== 'lucide') return { missing: 'set' as const, set }
  return ICONS[name] ? { data: { body: ICONS[name], width: 24, height: 24, left: 0, top: 0 } } : { missing: 'icon' as const, set, suggestions: [] as string[] }
}
/** Compiles for the server and the browser; gives the warnings, the server's (each said once, as the plugin does). */
const compileBoth = (source: string, file: string, options: object = {}) => {
  let warnings: ClarusError[] = []
  for (const target of ['server', 'client'] as const) {
    const out = compile(source, { file, target, clientUrl: '/demo-card.js', icon, ...options })
    if (target === 'server') warnings = out.warnings
  }
  return warnings
}

test('every code in the table has its page, and every page its code', () => {
  expect(pages.sort()).toEqual([...codes].sort())
})

test('codes are CL and four digits, in order from CL0001 with none skipped', () => {
  expect(codes).toEqual(codes.map((_, i) => `CL${String(i + 1).padStart(4, '0')}`))
})

test.each(codes)('%s: its page has a title and a description, a wrong example that fails (or warns) with this code, and a right one that compiles cleanly', (code) => {
  const p = page(code)
  expect(p.title, 'title').toBe(CODES[code as keyof typeof CODES].title)
  expect(p.description, 'description').toBeTruthy()
  expect(p.wrong, 'a ```tscl block under ## Wrong').toBeTruthy()
  expect(p.right, 'a ```tscl block under ## Right').toBeTruthy()
  // A warning's code: the wrong example compiles and warns with it
  let thrown: unknown, warned: ClarusError[] = []
  try { warned = compileBoth(p.wrong!, p.file, p.options) } catch (e) { thrown = e }
  if (thrown) expect((thrown as ClarusError).code, (thrown as Error).message).toBe(code)
  else expect(warned.map((w) => w.code), 'the wrong example fails, or warns, with this code').toContain(code)
  expect(compileBoth(p.right!, p.file, p.options).map((w) => w.message), 'the right example compiles without a warning').toEqual([])
  // and does what it shows (#2088 review: a counter on a plain `let` compiled, and never counted)
  expect(lint(p.right!, p.file).map((m) => `${m.rule}: ${m.message}`)).toEqual([])
})

// The errors the parser passes on from where they were made: the script's TypeScript (strip-types.ts) and the <style>
// checks (style-check.ts). Their codes come with those files (#2076 phase 3, PASSED_ON's files join COVERED then): until
// then they're thrown uncoded, and the docs say so.
const PASSED_ON = ['e.code', 'checked.error.code', 'bad.code']
// The two script-analysis messages ir.ts passes on uncoded (outerIndexIn, runtimeShadow, both in script.ts): named, so a
// new fail(undefined, …) anywhere else, the parser's included, still fails here (#2095 review).
const UNCODED_FAILS: Record<string, string[]> = { 'src/compiler/ir.ts': ['outer.message', 'shadow.message'] }

test('every error the covered files make has a CL code; the only others are passed on from the files not covered yet', () => {
  for (const file of COVERED) {
    const source = readFileSync(resolve(pkg, file), 'utf8')
    const calls = [...source.matchAll(/\bfail\((?!text: )([^,)]*)/g)].map((m) => m[1]!.trim())
    if (file.endsWith('parse.ts')) expect(calls.length, file).toBeGreaterThan(0)
    expect(calls.filter((first) => !/^'CL\d{4}'$/.test(first) && !PASSED_ON.includes(first) && first !== 'undefined'), file).toEqual([])
    // Any spacing, line breaks included (#2095 review): `fail(\n  undefined,\n  …)` is the same call
    const uncoded = [...source.matchAll(/\bfail\(\s*undefined\s*,\s*([^,)]*)/g)].map((m) => m[1]!.trim())
    expect(uncoded, `${file}: fail(undefined, …)`).toEqual(UNCODED_FAILS[file] ?? [])
  }
})

// A ClarusError made in a covered file names its code too; the others there: one only for its line and column (''),
// the script analysis's and the style checks' messages passed on (phase 3), and a check of the compiler itself. The
// style warning by its own constructor: a local fail(code, text) helper that drops its code isn't exempt (review).
const UNCODED = [/^new ClarusError\('', /, /^new ClarusError\((?:m\.message|w\.text), /, /^new ClarusError\(text, options\.file, source, s\.start \+ head\.length \+ at\)/, /^new ClarusError\(`no fill number /]
test('every ClarusError made in the covered files has a code, but for the few named here', () => {
  for (const file of COVERED) {
    const source = readFileSync(resolve(pkg, file), 'utf8')
    const made = source.split('\n').flatMap((line) => line.match(/new ClarusError\(.*/g) ?? [])
    expect(made.filter((m) => !/, '?(?:CL\d{4}'|code)\)/.test(m) && !UNCODED.some((u) => u.test(m))), file).toEqual([])
  }
})

test('the passed-on errors are uncoded so far (#2088 review), so callers keep a fallback for a ClarusError without code', () => {
  const codeOf = (source: string) => { try { parse(source, 'demo.tscl'); return 'none thrown' } catch (e) { return (e as ClarusError).code } }
  expect(codeOf('<script lang="ts">let x: = 1</script>')).toBeUndefined() // the script's TypeScript
  expect(codeOf('<p>x</p>\n<style>a {</style>')).toBeUndefined() // a <style> check
})

test('every code in the table is used by the compiler', () => {
  const dir = resolve(pkg, 'src/compiler')
  const sources = readdirSync(dir).filter((f) => f.endsWith('.ts') && f !== 'codes.ts').map((f) => readFileSync(resolve(dir, f), 'utf8')).join('\n')
  expect(codes.filter((code) => !sources.includes(`'${code}'`))).toEqual([])
})

test('a ClarusError carries its code; its message is as before (file:line:column text)', () => {
  let thrown: ClarusError | undefined
  try { compile('<script lang="js">const n = 1</script>\n<p>{{ n }}</p>\n', { file: 'src/components/demo-card.tscl', target: 'server' }) } catch (e) { thrown = e as ClarusError }
  expect(thrown?.code).toBe('CL0004')
  expect(thrown?.message).toBe('src/components/demo-card.tscl:1:9 <script lang> takes "ts"')
})
