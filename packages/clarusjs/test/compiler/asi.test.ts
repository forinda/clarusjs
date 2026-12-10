// @vitest-environment happy-dom
// #844: every statement the compiler writes ends with `;`, so a script line that starts with `(` or `[` is a statement
// of its own (no ASI hazard: `__cl_props[1, 2]…`, `""(…)`), on the server and in the browser.
import { beforeEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'

beforeEach(() => { document.body.innerHTML = '' })
const g = globalThis as Record<string, any>

async function run(source: string, name: string, props: Record<string, unknown> = {}) {
  const file = `${name}.tscl`
  const server = await importCode(compile(source, { file, target: 'server', clientUrl: '/x.tscl?import' }).code, `${name}-s`)
  const html: string = await server.render(props)
  const client = await importCode(compile(source, { file, target: 'client' }).code, `${name}-c`)
  document.body.innerHTML = html
  client.attach(document.querySelector('cl-island'), props)
  return html.replace(/<!--.*?-->/g, "")
}

test('a script whose first line starts with (', async () => {
  const src = `<script lang="ts">
  (() => { (globalThis as any).__asiParen = ((globalThis as any).__asiParen ?? 0) + 1 })()
  let count = state(0)
</script>
<button (click)="count++">{{ count }}</button>
`
  const html = await run(src, 'asi-paren')
  expect(html).toContain('>0</button>')
  expect(g.__asiParen).toBe(2) // once on the server, once in the browser
  document.querySelector('button')!.click()
  expect(document.querySelector('button')!.textContent).toBe('1')
})

test('a first line starting with [ after destructured props', async () => {
  const src = `<script lang="ts">
  [1, 2].forEach((n) => { (globalThis as any).__asiBracket = ((globalThis as any).__asiBracket ?? 0) + n })
  const { tone = 'a' } = defProps<{ tone?: string }>()
  let count = state(0)
</script>
<button (click)="count++">{{ tone }} {{ count }}</button>
`
  const html = await run(src, 'asi-bracket', { tone: 'b' })
  expect(html).toContain('>b 0</button>')
  expect(g.__asiBracket).toBe(6)
})

test('a first line starting with ( after a props object', async () => {
  const src = `<script lang="ts">
  (globalThis as any).__asiProps = ((globalThis as any).__asiProps ?? 0) + 1
  const props = defProps<{ tone?: string }>(() => ({ tone: 'a' }))
  let count = state(0)
</script>
<button (click)="count++">{{ props.tone }} {{ count }}</button>
`
  const html = await run(src, 'asi-props')
  expect(html).toContain('>a 0</button>')
  expect(g.__asiProps).toBe(2)
})

test('a first line starting with ( after provide()', async () => {
  const src = `<script lang="ts">
  (globalThis as any).__asiProvide = ((globalThis as any).__asiProvide ?? 0) + 1
  provide('x', () => 1)
  let count = state(0)
</script>
<button (click)="count++">{{ count }}</button>
`
  await run(src, 'asi-provide')
  expect(g.__asiProvide).toBe(2)
})
