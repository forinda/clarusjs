// @vitest-environment happy-dom
// Attaching an island whose @for has many rows: wiring a row looks only inside that row, so the work grows with the
// rows, not with their square. Counted (DOM steps and position checks), not timed.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })

const src = (rows: number) => `<script>
  let rows = state(Array.from({ length: ${rows} }, (_, i) => ({ name: 'r' + i, n: i })))
</script>
<ul>
  @for (row of rows; track $index) {
    <li><input class="name" [(value)]="rows[$index].name"> <b>{{ row.n }}</b> <button (click)="rows = rows.filter((_, i) => i !== $index)">x</button></li>
  }
</ul>
`

/** DOM work during `fn`: sibling and child steps, and compareDocumentPosition calls. */
async function work(fn: () => Promise<void>): Promise<number> {
  // Where the DOM defines them: walk up from a real node (the global Node may be another class).
  const definer = (name: string) => {
    let o: object | null = document.createComment('')
    while (o && !Object.getOwnPropertyDescriptor(o, name)) o = Object.getPrototypeOf(o)
    return o!
  }
  let n = 0
  const undo: (() => void)[] = []
  for (const name of ['nextSibling', 'previousSibling', 'firstChild', 'compareDocumentPosition']) {
    const o = definer(name)
    const d = Object.getOwnPropertyDescriptor(o, name)!
    Object.defineProperty(o, name, d.get
      ? { ...d, get() { n++; return d.get!.call(this) } }
      : { ...d, value(this: Node, ...args: unknown[]) { n++; return d.value.apply(this, args) } })
    undo.push(() => Object.defineProperty(o, name, d))
  }
  try { await fn() } finally { for (const u of undo) u() }
  return n
}

async function attachCost(rows: number, name: string) {
  const code = src(rows)
  const s = await importCode(compile(code, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).code, name + '-s')
  const c = await importCode(compile(code, { file: 'x.tscl', target: 'client' }).code, name + '-c')
  document.body.innerHTML = s.render({})
  const cost = await work(() => attachAll(document, async () => c))
  // A failed attach would look cheap: it must have attached.
  const island = document.querySelector('cl-island')!
  expect(island.hasAttribute('data-cl-ready')).toBe(true)
  expect(island.hasAttribute('data-cl-error')).toBe(false)
  return cost
}

test('attaching 4 times the rows costs about 4 times the DOM work, not 16', async () => {
  const small = await attachCost(50, 'scale50')
  document.body.innerHTML = ''
  const big = await attachCost(200, 'scale200')
  expect(document.querySelectorAll('li[data-cl-a], li').length).toBe(200)
  expect(big / small).toBeLessThan(6)
}, 60_000)

// #832 item 1: a click finds its handlers through the element, not by checking every row's (467 ms on row 5,000).
test('a click on the last row costs the same DOM work with 400 rows as with 50', async () => {
  const cost = async (rows: number) => {
    const code = `<script>
  let rows = state(Array.from({ length: ${rows} }, (_, i) => i))
  let picked = state(-1)
</script>
<div><p class="p">{{ picked }}</p><ul>
@for (r of rows; track r) { <li><button (click)="picked = r">{{ r }}</button></li> }
</ul></div>
`
    const s = await importCode(compile(code, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).code, `click${rows}-s`)
    const c = await importCode(compile(code, { file: 'x.tscl', target: 'client' }).code, `click${rows}-c`)
    document.body.innerHTML = s.render({})
    await attachAll(document, async () => c)
    const buttons = document.querySelectorAll('button')
    const n = await work(async () => { buttons[rows - 1]!.click() })
    expect(document.querySelector('.p')!.textContent).toBe(String(rows - 1))
    document.body.innerHTML = ''
    return n
  }
  const small = await cost(50)
  const big = await cost(400)
  expect(big).toBeLessThanOrEqual(small + 10)
}, 60_000)

test('openSlots: counted from the left inside a batch, the same as from the right outside one', async () => {
  const { keepSlots, openSlots } = await import('../../src/runtime/dom.ts')
  let seed = 7
  const random = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31
  for (let round = 0; round < 50; round++) {
    const parent = document.createElement('div')
    for (let i = 0; i < 30; i++) {
      const r = random()
      parent.append(r < 0.25 ? document.createComment('[s') : r < 0.45 ? document.createComment(']s') : r < 0.55 ? document.createComment('[1') : document.createElement('i'))
    }
    const nodes = [...parent.childNodes]
    const outside = nodes.map((n) => openSlots(n))
    expect(keepSlots(() => nodes.map((n) => openSlots(n)))).toEqual(outside)
    expect(keepSlots(() => [...nodes].reverse().map((n) => openSlots(n)).reverse())).toEqual(outside) // in any order
  }
})
