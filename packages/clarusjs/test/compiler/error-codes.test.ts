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
// The files whose every error has a code, phase by phase (#2076): the parser, the compiler's checks, then the script
// analysis and the style checks (phase 3). lint.ts's rules have theirs by rule (lint-codes.test.ts).
const COVERED = ['src/compiler/parse.ts', 'src/compiler/ir.ts', 'src/compiler/index.ts', 'src/compiler/icon.ts', 'src/compiler/emit-fill.ts', 'src/compiler/components.ts',
  'src/compiler/script.ts', 'src/compiler/factories.ts', 'src/compiler/loops.ts', 'src/compiler/strip-types.ts', 'src/compiler/style-check.ts', 'src/compiler/scoped-css.ts']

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
  // A lint rule's code: the wrong example compiles, and lint reports it with this code
  if (CODES[code as keyof typeof CODES].area === 'lint') {
    expect(thrown, 'a lint rule\'s wrong example compiles').toBeUndefined()
    expect(lint(p.wrong!, p.file).map((m) => m.code), 'lint reports the wrong example with this code').toContain(code)
  } else if (thrown) expect((thrown as ClarusError).code, (thrown as Error).message).toBe(code)
  else expect(warned.map((w) => w.code), 'the wrong example fails, or warns, with this code').toContain(code)
  expect(compileBoth(p.right!, p.file, p.options).map((w) => w.message), 'the right example compiles without a warning').toEqual([])
  // and does what it shows (#2088 review: a counter on a plain `let` compiled, and never counted)
  expect(lint(p.right!, p.file).map((m) => `${m.rule}: ${m.message}`)).toEqual([])
})

// The errors the parser passes on from where they were made: the script's TypeScript (strip-types.ts, factories.ts)
// and the <style> checks (style-check.ts), each with its code (their types require one).
const PASSED_ON = ['e.code', 'checked.error.code', 'bad.code', 'shadow.code']

test('every error the covered files make has a CL code, or passes on one made with its code', () => {
  for (const file of COVERED) {
    const source = readFileSync(resolve(pkg, file), 'utf8')
    const calls = [...source.matchAll(/\bfail\((?!text: |message: )([^,)]*)/g)].map((m) => m[1]!.trim())
    if (file.endsWith('parse.ts')) expect(calls.length, file).toBeGreaterThan(0)
    expect(calls.filter((first) => !/^'CL\d{4}'$/.test(first) && !PASSED_ON.includes(first)), file).toEqual([])
  }
})

// A ClarusError or StripError made in a covered file names its code too (on the same line, as its last argument, or
// before its related places and fix, #2076 P4): but
// one made only for its line and column (''), and a check of the compiler itself. A problem found and reported later
// (a style problem, a write to a copy) has a required `code` in its type.
const UNCODED = [/^new ClarusError\('', /, /^new ClarusError\(`no fill number /]
test('every ClarusError and StripError made in the covered files has a code, but for the few named here', () => {
  for (const file of COVERED) {
    const source = readFileSync(resolve(pkg, file), 'utf8')
    const made = source.split('\n').flatMap((line) => line.match(/new (?:ClarusError|StripError)\(.*/g) ?? [])
    expect(made.filter((m) => !/, (?:'CL\d{4}'|(?:[\w.]+\.)?code)(?:, [^;]*)?\)/.test(m) && !UNCODED.some((u) => u.test(m))), file).toEqual([])
  }
})

test('the script\'s TypeScript and a <style> check give their codes (#2076 phase 3)', () => {
  const codeOf = (source: string) => { try { parse(source, 'demo.tscl'); return 'none thrown' } catch (e) { return (e as ClarusError).code } }
  expect(codeOf('<script lang="ts">let x: = 1</script>')).toBe('CL0059') // the script's TypeScript
  expect(codeOf('<p>x</p>\n<style>a {</style>')).toBe('CL0076') // a <style> check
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
