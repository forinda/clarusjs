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
const COVERED = ['src/compiler/parse.ts']

/** A page's frontmatter and its two examples (the first ```tscl block under ## Wrong, and under ## Right). */
function page(code: string) {
  const text = readFileSync(resolve(errors, `${code}.md`), 'utf8')
  const front = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? ''
  const field = (name: string) => { const v = new RegExp(`^${name}: (.+)$`, 'm').exec(front)?.[1]; return v?.startsWith('"') ? JSON.parse(v) as string : v } // a JSON string is YAML
  const example = (heading: string) => new RegExp(`^## ${heading}\\n[\\s\\S]*?\`\`\`tscl[^\\n]*\\n([\\s\\S]*?)\`\`\``, 'm').exec(text)?.[1]
  return { text, title: field('title'), description: field('description'), file: field('file') ?? 'src/components/demo-card.tscl', wrong: example('Wrong'), right: example('Right') }
}
const compileBoth = (source: string, file: string) => { for (const target of ['server', 'client'] as const) compile(source, { file, target, clientUrl: '/demo-card.js' }) }

test('every code in the table has its page, and every page its code', () => {
  expect(pages.sort()).toEqual([...codes].sort())
})

test('codes are CL and four digits, in order from CL0001 with none skipped', () => {
  expect(codes).toEqual(codes.map((_, i) => `CL${String(i + 1).padStart(4, '0')}`))
})

test.each(codes)('%s: its page has a title and a description, a wrong example that fails with this code, and a right one that compiles', (code) => {
  const p = page(code)
  expect(p.title, 'title').toBe(CODES[code as keyof typeof CODES].title)
  expect(p.description, 'description').toBeTruthy()
  expect(p.wrong, 'a ```tscl block under ## Wrong').toBeTruthy()
  expect(p.right, 'a ```tscl block under ## Right').toBeTruthy()
  let thrown: unknown
  try { compileBoth(p.wrong!, p.file) } catch (e) { thrown = e }
  expect(thrown, 'the wrong example fails').toBeInstanceOf(ClarusError)
  expect((thrown as ClarusError).code, (thrown as Error).message).toBe(code)
  expect(() => compileBoth(p.right!, p.file)).not.toThrow()
  // and does what it shows (#2088 review: a counter on a plain `let` compiled, and never counted)
  expect(lint(p.right!, p.file).map((m) => `${m.rule}: ${m.message}`)).toEqual([])
})

// The errors the parser passes on from where they were made: the script's TypeScript (strip-types.ts) and the <style>
// checks (style-check.ts). Their codes come with those files (#2076 phase 3, PASSED_ON's files join COVERED then): until
// then they're thrown uncoded, and the docs say so.
const PASSED_ON = ['e.code', 'checked.error.code', 'bad.code']

test('every error the covered files make has a CL code; the only others are passed on from the files not covered yet', () => {
  for (const file of COVERED) {
    const source = readFileSync(resolve(pkg, file), 'utf8')
    const calls = [...source.matchAll(/\bfail\((?!text: )([^,)]*)/g)].map((m) => m[1]!.trim())
    expect(calls.length, file).toBeGreaterThan(0)
    expect(calls.filter((first) => !/^'CL\d{4}'$/.test(first) && !PASSED_ON.includes(first)), file).toEqual([])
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
