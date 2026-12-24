// @vitest-environment happy-dom
// A @for whose list in the browser isn't the one the server rendered (it reads something the server can't see: the
// URL, storage). Attaching renders the browser's list instead of adopting rows that don't match it.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })

const src = `<script>
  const all = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]
  let only = state('')
  // The server renders all four; the browser starts from what it knows (here: two), as with ?q= in the URL.
  const shown = derived(() => all.slice(0, globalThis.__seen).filter((x) => !only || x.id === only))
</script>
<div>
<ul>@for (x of shown; track x.id) {<li>{{ x.id }}</li>} @empty {<li class="none">none</li>}</ul>
<button (click)="only = 'zz'">none</button>
</div>
`
let n = 0
async function mount() {
  const s = await importCode(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).code, `fad-s-${n}`)
  const c = await importCode(compile(src, { file: 'x.tscl', target: 'client' }).code, `fad-c-${n++}`)
  ;(globalThis as { __seen?: number }).__seen = 4 // what the server sees
  document.body.innerHTML = s.render({})
  ;(globalThis as { __seen?: number }).__seen = 2 // what the browser sees
  const errors: unknown[] = []
  const log = console.error
  console.error = (...a: unknown[]) => { errors.push(a) }
  try { await attachAll(document, async () => c) } finally { console.error = log }
  return errors
}
const items = () => [...document.querySelectorAll('li')].map((l) => l.textContent)

test('fewer items in the browser than the server rendered: attaches, and shows the browser\'s list', async () => {
  expect(await mount()).toEqual([])
  expect(document.querySelector('cl-island')!.hasAttribute('data-cl-ready')).toBe(true)
  expect(items()).toEqual(['a', 'b'])
  ;(document.querySelector('button') as HTMLButtonElement).click()
  expect(items()).toEqual(['none']) // and it keeps working
})

test('#1753: a list that lost a row before attach keeps the server\'s other rows (by track key), not all re-rendered', async () => {
  const src2 = `<script>
  const all = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]
  const shown = state(all.filter((x) => globalThis.__keep.includes(x.id)))
</script>
<div>
<ul>@for (x of shown; track x.id) {<li>{{ x.id }}</li>}</ul>
<button (click)="shown = [...shown, { id: 'e' }]">add</button>
</div>
`
  const s = await importCode(compile(src2, { file: 'y.tscl', target: 'server', clientUrl: '/y.js' }).code, `fad-s-${n}`)
  const c = await importCode(compile(src2, { file: 'y.tscl', target: 'client' }).code, `fad-c-${n++}`)
  ;(globalThis as { __keep?: string[] }).__keep = ['a', 'b', 'c', 'd']
  document.body.innerHTML = s.render({})
  const before = new Map([...document.querySelectorAll('li')].map((l) => [l.textContent, l]))
  ;(globalThis as { __keep?: string[] }).__keep = ['a', 'c', 'd'] // b went between the server render and attach
  document.querySelector('cl-island')!.removeAttribute('s') // the browser's own state, as from storage
  await attachAll(document, async () => c)
  const lis = [...document.querySelectorAll('li')]
  expect(lis.map((l) => l.textContent)).toEqual(['a', 'c', 'd'])
  expect(lis.map((l) => before.get(l.textContent!) === l)).toEqual([true, true, true])
  ;(document.querySelector('button') as HTMLButtonElement).click()
  expect(items()).toEqual(['a', 'c', 'd', 'e']) // and the adopted rows stay wired in the list
})

test('#1753: kept rows are put in the browser\'s order, and a key with --> in it stays inside its marker', async () => {
  const src3 = `<script>
  const all = [{ id: 'a-->' }, { id: 'b' }, { id: 'c' }]
  const shown = state(globalThis.__order.map((i) => all[i]))
</script>
<div>
<ul>@for (x of shown; track x.id) {<li>{{ x.id }}</li>}</ul>
<button (click)="shown = []">clear</button>
</div>
`
  const s = await importCode(compile(src3, { file: 'z.tscl', target: 'server', clientUrl: '/z.js' }).code, `fad-s-${n}`)
  const c = await importCode(compile(src3, { file: 'z.tscl', target: 'client' }).code, `fad-c-${n++}`)
  ;(globalThis as { __order?: number[] }).__order = [0, 1, 2]
  document.body.innerHTML = s.render({})
  expect(document.querySelectorAll('li')).toHaveLength(3) // the key didn't end its comment early
  const before = new Map([...document.querySelectorAll('li')].map((l) => [l.textContent, l]))
  ;(globalThis as { __order?: number[] }).__order = [2, 0]
  document.querySelector('cl-island')!.removeAttribute('s')
  await attachAll(document, async () => c)
  const lis = [...document.querySelectorAll('li')]
  expect(lis.map((l) => l.textContent)).toEqual(['c', 'a-->'])
  expect(lis.every((l) => before.get(l.textContent!) === l)).toBe(true)
  ;(document.querySelector('button') as HTMLButtonElement).click()
  expect(items()).toEqual([])
})

test('#1753: a track key no URI encoding can take (a lone surrogate) renders and attaches', async () => {
  const src4 = `<script>
  const all = [{ id: '\\ud800' }, { id: 'b-%2D' }, { id: 'c' }]
  const shown = state(all.slice(globalThis.__from))
</script>
<ul>@for (x of shown; track x.id) {<li>{{ x.id }}</li>}</ul>
`
  const s = await importCode(compile(src4, { file: 'w.tscl', target: 'server', clientUrl: '/w.js' }).code, `fad-s-${n}`)
  const c = await importCode(compile(src4, { file: 'w.tscl', target: 'client' }).code, `fad-c-${n++}`)
  ;(globalThis as { __from?: number }).__from = 0
  document.body.innerHTML = s.render({})
  const before = [...document.querySelectorAll('li')]
  ;(globalThis as { __from?: number }).__from = 1
  document.querySelector('cl-island')!.removeAttribute('s')
  await attachAll(document, async () => c)
  expect([...document.querySelectorAll('li')]).toEqual(before.slice(1))
})

test('#1753: a track key with markup in it writes none into the marker (raw text elements parse no comments)', async () => {
  const src5 = `<script>
  const shown = state([{ id: '</noscript><img src=x onerror=alert(1)>' }, { id: '&"\\'' }])
</script>
<div>
<ul>@for (x of shown; track x.id) {<li>{{ x.id }}</li>}</ul>
<button (click)="shown = []">clear</button>
</div>
`
  const s = await importCode(compile(src5, { file: 'v.tscl', target: 'server', clientUrl: '/v.js' }).code, `fad-s-${n++}`)
  const html: string = s.render({})
  const markers = html.match(/<!--\[r:[^]*?-->/g)!
  expect(markers).toHaveLength(2)
  for (const m of markers) expect(m.slice(4, -3)).not.toMatch(/[<>&"']/)
})

/** A keyed list rendered on the server with `server`'s ids, attached in a browser that sees `browser`'s. */
async function keyed(row: string, server: unknown[], browser: unknown[]) {
  const src = `<script>\n  const shown = state(globalThis.__ids)\n</script>\n<ul>@for (x of shown; track x) {${row}}</ul>\n`
  const s = await importCode(compile(src, { file: 'k.tscl', target: 'server', clientUrl: '/k.js' }).code, `fad-s-${n}`)
  const c = await importCode(compile(src, { file: 'k.tscl', target: 'client' }).code, `fad-c-${n++}`)
  ;(globalThis as { __ids?: unknown[] }).__ids = server
  document.body.innerHTML = s.render({})
  ;(globalThis as { __ids?: unknown[] }).__ids = browser
  document.querySelector('cl-island')!.removeAttribute('s')
  await attachAll(document, async () => c)
}

test('#1777 review: a comment the author wrote in a row (<!--[example]-->) is no row or @empty marker', async () => {
  await keyed('<li><!--[example]--><!--[e]x-->{{ x }}</li>', ['a', 'b', 'c'], ['a', 'c'])
  expect(items()).toEqual(['a', 'c'])
  expect(document.querySelector('cl-island')!.hasAttribute('data-cl-ready')).toBe(true)
})

test('#1777 review: keys that differ only by type (1 and "1") never adopt each other\'s row', async () => {
  const seen: Element[] = []
  const observe = new MutationObserver(() => { if (!seen.length) seen.push(...document.querySelectorAll('li')) })
  observe.observe(document.body, { childList: true })
  await keyed('<li>{{ typeof x }}</li>', [1, '1'], [1, '1', 2])
  observe.disconnect()
  const [serverNumber] = seen
  expect(items()).toEqual(['number', 'string', 'number'])
  // The server's number row is never the string item's row: what it held before attach stays with its own key
  expect(document.querySelectorAll('li')[1]).not.toBe(serverNumber)
})

test('#1777 review: a row key is written without CR or NUL, which HTML parsing would change (CR to LF, NUL to U+FFFD)', async () => {
  const { rowKey } = await import('../../src/runtime/display.ts')
  expect(rowKey('a\rb\u0000c')).not.toMatch(/[\r\u0000]/)
  expect(rowKey('a\rb')).not.toBe(rowKey('a\nb'))
  expect(new Set(['\r', '\u0000', '%d', '%0', '%', '-'].map(rowKey)).size).toBe(6) // still one marker per key
})
