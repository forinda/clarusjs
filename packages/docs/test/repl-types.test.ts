// #1387: types in the playground: errors, hover and completions from TypeScript, over the code `clarusjs check` reads.
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import ts from 'typescript6'
import { beforeAll, expect, test } from 'vitest'
import { clarusjsDeclarations } from '../src/repl/bundle.ts'
import { createTypes } from '../src/repl/types.ts'

let types: ReturnType<typeof createTypes>
beforeAll(() => {
  const dir = dirname(createRequire(import.meta.url).resolve('typescript6/lib/typescript.js'))
  const libs = Object.fromEntries(readdirSync(dir).filter((f) => /^lib\..*\.d\.ts$/.test(f)).map((f) => [f, readFileSync(join(dir, f), 'utf8')]))
  types = createTypes(ts, libs, clarusjsDeclarations())
}, 60_000)

const source = `<script>
  let count = state(0)
  let name = state('Ada')
</script>

<div>
  <button type="button" (click)="count++">{{ count.toFixed(1) }}</button>
  <p>{{ name.nope }}</p>
</div>
`

test('a template type error is on its place in the source', () => {
  const [error, ...rest] = types.diagnostics(source)
  expect(rest).toEqual([])
  expect(source.slice(error.from, error.to)).toBe('nope')
  expect(error.message).toContain("Property 'nope' does not exist on type 'string'")
})

test('an unknown import is not an error (the playground has no packages to read)', () => {
  expect(types.diagnostics(`<script>\n  import { x } from 'some-package'\n  const f = x\n</script>\n<p>{{ f }}</p>\n`)).toEqual([])
})

// #1769: clarusjs's own entry points are typed, from their declarations
const withForm = `<script>
  import { form } from 'clarusjs/forms'
  import { resource } from 'clarusjs/fetch'
  import { navigate } from 'clarusjs/navigation'
  let values = state({ name: '' })
  const f = form(values)
  const r = resource(async () => 1)
</script>
<p>{{ f.valid }} {{ r.value }}</p>
`

test('#1769: clarusjs imports are typed: hover shows their signature and docs, members complete', () => {
  expect(types.diagnostics(withForm)).toEqual([])
  const hover = types.hover(withForm, withForm.indexOf('form(') + 1)
  expect(hover?.text).toMatch(/form<.*>\(values: .*options\?: FormOptions/s)
  expect(hover?.text).toContain("A form's engine")
  expect(types.hover(withForm, withForm.indexOf('navigate }') + 1)?.text).toContain('function navigate(')
  const dot = withForm.replace('{{ f.valid }}', '{{ f. }}')
  const members = types.completions(dot, dot.indexOf('f. }}') + 2)!.map((c) => c.label)
  expect(members).toEqual(expect.arrayContaining(['valid', 'errors', 'submit', 'focus']))
  // A mistake in their use is an error now, and a clarusjs entry point that doesn't exist is one too
  const wrong = withForm.replace('{{ f.valid }}', '{{ f.nope }}')
  expect(types.diagnostics(wrong).map((d) => wrong.slice(d.from, d.to))).toEqual(['nope'])
  const typo = `<script>\n  import { form } from 'clarusjs/froms'\n</script>\n<p></p>\n`
  expect(types.diagnostics(typo).map((d) => d.message)).toEqual([expect.stringContaining("'clarusjs/froms'")])
})

test('hover gives the type of a name in the script and in the template', () => {
  const inScript = types.hover(source, source.indexOf('count'))
  expect(inScript?.text).toContain('count: number')
  expect(source.slice(inScript!.from, inScript!.to)).toBe('count')
  expect(types.hover(source, source.indexOf('name.nope') + 1)?.text).toContain('name: string')
  expect(types.hover(source, source.indexOf('<div>') + 1)).toBeNull() // markup is HTML's
  expect(types.hover(source, source.indexOf('nope') + 1)).toBeNull() // unknown: its error says so, not a bare `any`
})

test('completions: the script\'s names in a hole, and members after a dot, even half typed', () => {
  const hole = `<script>\n  let count = state(0)\n</script>\n<p>{{ co }}</p>\n`
  const names = types.completions(hole, hole.indexOf('co }}') + 2)!.map((c) => c.label)
  expect(names).toContain('count')
  expect(names.some((n) => n.startsWith('__cl'))).toBe(false)
  const dot = `<script>\n  let name = state('Ada')\n</script>\n<p>{{ name. }}</p>\n`
  const members = types.completions(dot, dot.indexOf('. }}') + 1)!
  expect(members.map((c) => c.label)).toEqual(expect.arrayContaining(['toUpperCase', 'length']))
  expect(members.find((c) => c.label === 'toUpperCase')?.type).toBe('method')
  const script = `<script>\n  let name = state('Ada')\n  name.\n</script>\n<p>{{ name }}</p>\n`
  expect(types.completions(script, script.indexOf('name.\n') + 5)!.map((c) => c.label)).toContain('toUpperCase')
})
