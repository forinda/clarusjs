// @vitest-environment happy-dom
// #841 P3, #844-4, #845 N6, #839 P2: inside `@for (r of LIST)`, a read of LIST[$index] (that loop's own index) is the
// row's item: it compiles to `r`, so a row's bindings follow their own item, not the whole list, and a write to one
// row doesn't re-run every other row's.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })

let n = 0
async function mount(src: string, globals: Record<string, unknown> = {}) {
  const id = `rr${n++}`
  Object.assign(globalThis, globals)
  const s = await importCode(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).code, id + '-s')
  const c = await importCode(compile(src, { file: 'x.tscl', target: 'client' }).code, id + '-c')
  document.body.innerHTML = s.render({})
  await attachAll(document, async () => c)
}
const client = (src: string) => compile(src, { file: 'x.tscl', target: 'client' }).code
const type = (el: Element, value: string) => {
  (el as HTMLInputElement).value = value
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

const rows = `<script>
  let rows = state([{ id: 1, n: 'a' }, { id: 2, n: 'b' }])
</script>
<ul>
  @for (r of rows; track r.id) {
    <li><input [(value)]="rows[$index].n" /><span>{{ seen($index, rows[$index].n) }}</span></li>
  }
</ul>
`

test('a write to one row re-runs that row\'s bindings, not another row\'s', async () => {
  const runs: number[] = []
  await mount(rows, { seen: (i: number, v: string) => { runs.push(i); return v } })
  runs.length = 0
  type(document.querySelectorAll('input')[0]!, 'A')
  expect(document.querySelectorAll('span')[0]!.textContent).toBe('A')
  expect(document.querySelectorAll('span')[1]!.textContent).toBe('b')
  expect(runs).toEqual([0]) // row 1 didn't re-run
  // and the value written back is in the list
  type(document.querySelectorAll('input')[1]!, 'B')
  expect([...document.querySelectorAll('span')].map((s) => s.textContent)).toEqual(['A', 'B'])
  expect([...document.querySelectorAll('input')].map((i) => i.value)).toEqual(['A', 'B'])
})

test('reads of the list by the row\'s own index compile to the row\'s item', () => {
  const code = client(rows)
  expect(code).toContain('__cl_attr(__cl_c1, 0, "value", () => (r.get().n))')
  expect(code).not.toMatch(/rows\.get\(\)\[\$index\.get\(\)\]\.n\)\)/)
})

test('only the loop\'s own index and list: another index, another list, a shadowed name or an outer loop\'s $index stay as written', () => {
  const src = (body: string, head = 'r of rows; track r.id') => client(`<script>
  let rows = state([{ id: 1, n: 'a', kids: [{ id: 1, n: 'k' }] }])
  let other = state(['x'])
</script>
<ul>
  @for (${head}) {
    <li>${body}</li>
  }
</ul>
`)
  expect(src('{{ rows[$index + 1]?.n }}')).toContain('rows.get()[$index.get() + 1]')
  expect(src('{{ other[$index] }}')).toContain('other.get()[$index.get()]')
  expect(src('{{ ((rows) => rows[$index])([]) }}')).toContain('((rows) => rows[$index.get()])')
  // an alias of $index names this row too
  expect(src('{{ rows[i].n }}', 'r of rows; track r.id; let i = $index')).toContain('r.get().n')
  // in a nested loop the outer row by its alias; an inner item named like the outer one hides it
  const nested = src('@for (k of r.kids; track k.id) {<b>{{ rows[i].n }}</b>}', 'r of rows; track r.id; let i = $index')
  expect(nested).toContain('__cl_text(__cl_h[0], () => r.get().n)')
  const hidden = src('@for (r of other; track r) {<b>{{ rows[i].n }}</b>}', 'r of rows; track r.id; let i = $index')
  expect(hidden).toContain('rows.get()[i.get()].n')
})
