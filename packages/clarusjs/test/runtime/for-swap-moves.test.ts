// @vitest-environment happy-dom
// #1301 P7 (cheap variant): a @for whose rows only change places moves few rows. Two rows trading places moved every
// row between them, and a row dragged forward every row it passed.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { importCode } from '../helpers.ts'

const source = `<script>
  let items = state(Array.from({ length: 100 }, (_, i) => i))
  globalThis.__order = (next) => { items = next(items) }
</script>
<ul>@for (n of items; track n) {<li>{{ n }}</li>}</ul>`

const g = globalThis as { __order?: (f: (xs: number[]) => number[]) => void }

async function mount(name: string) {
  const s = await importCode(compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/x' }).code, `${name}-s`)
  const c = await importCode(compile(source, { file: 'x.tscl', target: 'client' }).code, `${name}-c`)
  document.body.innerHTML = s.render({})
  c.attach(document.querySelector('cl-island')!, {})
}

/** The rows moved (an <li> put somewhere) while the list takes `f`'s order; checks the page shows that order. */
function moves(f: (xs: number[]) => number[]): number {
  const ul = document.querySelector('ul')!
  const before = [...ul.querySelectorAll('li')].map((li) => Number(li.textContent))
  let count = 0
  const proto = Node.prototype as Node & { moveBefore?: unknown }
  const insert = proto.insertBefore
  // the <li>s going in, one by one or (new rows) in one fragment
  proto.insertBefore = function <T extends Node>(this: Node, n: T, ref: Node | null) { if ((n as Node).nodeName === 'LI') count++; else if ((n as Node).nodeType === 11) count += [...(n as Node).childNodes].filter((c) => c.nodeName === 'LI').length; return insert.call(this, n, ref) as T }
  try { g.__order!(f) } finally { proto.insertBefore = insert }
  expect([...ul.querySelectorAll('li')].map((li) => Number(li.textContent))).toEqual(f(before))
  return count
}

const swap = (i: number, j: number) => (xs: number[]) => { const c = [...xs]; [c[i], c[j]] = [c[j]!, c[i]!]; return c }
const shift = (from: number, to: number) => (xs: number[]) => { const c = [...xs]; c.splice(to, 0, ...c.splice(from, 1)); return c }

test('two rows trading places move two rows, wherever they are', async () => {
  await mount('swap1')
  expect(moves(swap(1, 98))).toBeLessThanOrEqual(2)
  expect(moves(swap(0, 99))).toBeLessThanOrEqual(2)
  expect(moves(swap(40, 41))).toBeLessThanOrEqual(2)
})

test('a row dragged forward or back moves one row', async () => {
  await mount('swap2')
  expect(moves(shift(3, 90))).toBe(1)
  expect(moves(shift(90, 3))).toBe(1)
  expect(moves(shift(0, 99))).toBe(1)
})

test('other reorders still end in the right order', async () => {
  await mount('swap3')
  moves((xs) => [...xs].reverse())
  moves((xs) => [...xs].sort((a, b) => (a % 7) - (b % 7) || a - b))
  moves(swap(5, 6))
})

// #841 P4: any reorder moves the fewest rows, those outside the longest run already in order (n - LIS).
const lis = (xs: number[]) => { const m: number[] = []; for (const x of xs) { let lo = 0, hi = m.length; while (lo < hi) { const h = (lo + hi) >> 1; if (m[h]! < x) lo = h + 1; else hi = h } m[lo] = x } return m.length }

test('#841 P4: two rows dragged forward move two rows, not every row they passed', async () => {
  await mount('lis1')
  expect(moves((xs) => shift(50, 99)(shift(10, 60)(xs)))).toBe(2)
})

test('#841 P4: a shuffle moves only the rows outside the longest run in order', async () => {
  await mount('lis2')
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const order = Array.from({ length: 100 }, (_, i) => i).sort(() => random() - 0.5)
  const n = moves(() => order)
  expect(n).toBe(100 - lis(order))
})

test('#841 P4: new rows and kept rows reordered together end in the right order', async () => {
  await mount('lis3')
  moves((xs) => [200, ...xs.slice(50), 201, ...xs.slice(10, 50).reverse(), 202])
  moves((xs) => xs.filter((n) => n % 3).reverse())
})

test('#841 P4: rows added at the end, or a row removed, move nothing', async () => {
  await mount('lis4')
  expect(moves((xs) => [...xs, 500, 501])).toBe(2) // the two new rows going in, nothing moved
  expect(moves((xs) => xs.filter((n) => n != 40))).toBe(0)
})
