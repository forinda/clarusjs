// @vitest-environment happy-dom
// #1129: a script that imports a name from 'clarusjs/runtime' the compiler imports for its own use too (state, derived,
// shared, effect) compiled to two imports of that name: a SyntaxError, so the island never loaded.
import { parse } from 'acorn'
import { beforeEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { ClarusError } from '../../src/compiler/errors.ts'
import { importCode } from '../helpers.ts'

beforeEach(() => { document.body.innerHTML = '' })

/** A module as a browser parses it: Vitest's import rewrites duplicate imports into separate bindings, so it loads them. */
const module = (code: string) => (parse(code, { ecmaVersion: 'latest', sourceType: 'module' }), code)

/** Compile for both targets, parse and load both modules, render and attach; returns the island's button. */
async function run(name: string, source: string, deps: Record<string, string> = {}) {
  const server = await importCode(module(compile(source, { file: `${name}.tscl`, target: 'server', clientUrl: '/x.tscl' }).code), `${name}-s`, deps)
  const client = await importCode(module(compile(source, { file: `${name}.tscl`, target: 'client' }).code), `${name}-c`, deps)
  document.body.innerHTML = server.render({})
  const island = document.querySelector('cl-island')!
  client.attach(island, {})
  return island.querySelector('button')!
}

const counter = (imports: string, body = 'let n = state(0)') =>
  `<script lang="ts">\n${imports}\n${body}\n</script>\n<button (click)="n++">{{ n }}</button>\n`

test.each([
  ['state', `import { state } from 'clarusjs/runtime'`],
  ['state, derived, shared, effect', `import { state, derived, shared, effect } from 'clarusjs/runtime'`],
  ['an alias', `import { state as s, derived as d } from 'clarusjs/runtime'`],
  ['a namespace', `import * as rt from 'clarusjs/runtime'`],
  ['a type', `import type { Signal } from 'clarusjs/runtime'`],
  ['a type specifier', `import { type Signal, state } from 'clarusjs/runtime'`],
  ['one the compiler needs nothing from', `import { batch } from 'clarusjs/runtime'`],
])('#1129: a script importing %s from clarusjs/runtime loads, and its island counts', async (_, imports) => {
  const button = await run('counter', counter(imports))
  expect(button.textContent).toBe('0')
  button.click()
  expect(button.textContent).toBe('1')
})

test('#1129: every runtime name the compiler adds unaliased, imported by the script too', async () => {
  const source = `<script lang="ts">
import { state, derived, shared, effect } from 'clarusjs/runtime'
import { store } from './store.ts'
const { start = 0 } = defProps<{ start?: number }>()
let n = state(start)
let s = shared(store)
const twice = derived(() => n * 2)
let seen = state(0)
effect(() => { seen = twice })
</script>
<button (click)="n++; s++">{{ n }} {{ twice }} {{ s }} {{ seen }}</button>
`
  const button = await run('all', source, { './store.ts': `import { state } from 'clarusjs/runtime'\nexport const store = state(5)\n` })
  expect(button.textContent).toBe('0 0 5 0')
  button.click()
  expect(button.textContent).toBe('1 2 6 2')
})

test('#1129: the compiler imports a runtime name once, beside the script\'s own import', () => {
  const { code } = compile(counter(`import { state } from 'clarusjs/runtime'`), { file: 'c.tscl', target: 'client' })
  expect(code.match(/^import .*\bstate\b.*$/gm)).toEqual([`import { state } from 'clarusjs/runtime'`])
})

// #1131: a script binding state, derived or shared any other way collided with the compiler's own import of the name
// (or had its calls compiled as signals, whoever's function it is). A located error at the binding now.
// The binding is on line 3, after the input on line 2 (an input alone needs the runtime's state).
const shadowCases: [string, string, string][] = (['state', 'derived', 'shared'] as const).flatMap((name): [string, string, string][] => [
  [name, 'an import from another module', `import { ${name} } from './store.ts'`],
  [name, 'an alias to it', `import { batch as ${name} } from 'clarusjs/runtime'`],
  [name, 'a function', `function ${name}(x: number) { return x }`],
  [name, 'a const', `const ${name} = (x: number) => x`],
  [name, 'a class', `class ${name} {}`],
  [name, 'a destructured name', `const { ${name} } = globalThis as any`],
])

test.each(shadowCases)('#1131: a script binding %s as %s is a located error at the binding', (name, how, binding) => {
  const source = `<script lang="ts">\nconst { label } = defProps<{ label: string }>()\n${binding}\nlet n = ${name}(1)\n</script>\n<button (click)="n++">{{ label }} {{ n }}</button>\n`
  const col = binding.search(new RegExp(`\\b${name}\\b`)) + 1
  for (const target of ['server', 'client'] as const) {
    let message = ''
    try { compile(source, { file: 'c.tscl', target, clientUrl: '/x' }) } catch (e) { expect(e, target).toBeInstanceOf(ClarusError); message = (e as Error).message }
    expect(message, target).toMatch(new RegExp(`^c\\.tscl:3:${col} \`${name}\` is the runtime's name in a component script`))
    expect(message).toContain(how === 'an import from another module' ? `import it under another name, as { ${name} as other` : how === 'an alias to it' ? 'import it under another name, as { batch as other' : 'rename this')
  }
})

test('#1131: the issue\'s case, an input alone and an imported state never called, is an error', () => {
  const source = `<script lang="ts">\nimport { state } from './store.ts'\nconst { label } = defProps<{ label: string }>()\nlet n = 0\n</script>\n<button (click)="n++">{{ label }} {{ n }}</button>\n`
  expect(() => compile(source, { file: 'c.tscl', target: 'client' })).toThrow(/^c\.tscl:2:10 `state` is the runtime's/)
})

test.each([
  ['a value never called, in an island that needs none of them', `<script>\nconst derived = 3\nconst shared = 'x'\nlet n = state(0)\n</script>\n<button (click)="n++">{{ n }} {{ derived }} {{ shared }}</button>\n`, '0 3 x', '1 3 x'],
  ['a name shadowed inside a function', `<script>\nlet n = state(0)\nfunction twice(v) { const state = (x) => x * 2; return state(v) }\n</script>\n<button (click)="n = twice(n + 1)">{{ n }} {{ twice(1) }}</button>\n`, '0 2', '2 2'],
  ['a parameter of that name, called in its function', `<script>\nconst derived = 3\nfunction f(derived) { return derived(1) }\nlet n = state(0)\n</script>\n<button (click)="n++">{{ n }} {{ f((x) => x + 1) }} {{ derived }}</button>\n`, '0 2 3', '1 2 3'],
  ['effect, which the compiler adds only when the script doesn\'t declare it', `<script>\nlet n = state(0)\nlet runs = 0\nfunction effect(fn) { runs++; fn() }\neffect(() => {})\n</script>\n<button (click)="n++">{{ n }} {{ runs }}</button>\n`, '0 1', '1 1'],
])('#1131: %s is allowed, and works', async (_, source, before, after) => {
  const server = await importCode(compile(source, { file: 'allowed.tscl', target: 'server', clientUrl: '/x.tscl' }).code, 'allowed-s')
  expect(server.render({}).replace(/<!--[^>]*-->|<[^>]*>/g, '')).toBe(before) // the server's HTML, before the island attaches
  const button = await run('allowed', source)
  expect(button.textContent).toBe(before)
  button.click()
  expect(button.textContent).toBe(after)
})

test('#1131: a stateless component\'s own state is allowed: nothing is compiled for the browser', () => {
  const source = `<script lang="ts">\nimport { state } from './store.ts'\nconst { label } = defProps<{ label: string }>()\n</script>\n<p>{{ label }}</p>\n`
  expect(compile(source, { file: 'c.tscl', target: 'client' }).code).toBe('export {}\n')
  expect(() => compile(source, { file: 'c.tscl', target: 'server', clientUrl: '/x' })).not.toThrow()
})
