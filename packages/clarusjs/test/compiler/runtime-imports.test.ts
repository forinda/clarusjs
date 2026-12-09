// @vitest-environment happy-dom
// #1129: a script that imports a name from 'clarusjs/runtime' the compiler imports for its own use too (state, derived,
// shared, effect) compiled to two imports of that name: a SyntaxError, so the island never loaded.
import { parse } from 'acorn'
import { beforeEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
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
