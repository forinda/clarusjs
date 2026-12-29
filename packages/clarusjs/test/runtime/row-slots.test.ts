// @vitest-environment happy-dom
// #1263: a <slot> in an island's @for is a row template. The server renders each row's fill; the island names the
// fill's own module (compile option `fill`) in its `f` attribute, and rows the browser adds render through it.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })
const island = `<script lang="ts">
  const props = defProps<{ items: { id: number; name: string }[] }>()
  let items = state(props.items)
  const add = () => { items = [...items, { id: items.length + 1, name: 'Grace <3' }] }
</script>
<div class="list">
  <ul>
    @for (item of items; track item.id) {
      <li><slot name="option" [option]="item">•</slot></li>
    }
  </ul>
  <button type="button" (click)="add()">Add</button>
</div>
`
const page = `@import pick-list from './pick-list.tscl'
<main>
  <pick-list [items]="[{ id: 1, name: 'Ada' }]">
    @slot('option', { option }) {<b>{{ option.name }}</b>}
  </pick-list>
</main>
`
const tick = () => new Promise((r) => setTimeout(r, 0))
let n = 0
async function mount(source = page, fillUrl: ((i: number) => string | undefined) | undefined = (i) => `/page.tscl?fill=${i}`) {
  const server = (src: string, file: string) => compile(src, { file, target: 'server', clientUrl: `/${file}`, scope: file.slice(0, 2), fillUrl }).code
  const p = await importCode(server(source, 'page.tscl'), `rs${n++}`, { './pick-list.tscl': server(island, 'pick-list.tscl') }, true)
  const c = await importCode(compile(island, { file: 'pick-list.tscl', target: 'client', scope: 'pi' }).code, `rs${n++}`)
  const fill = source.includes('@slot') ? await importCode(compile(source, { file: 'page.tscl', target: 'server', renderImports: true, fill: 0 }).code, `rs${n++}`, {}, true) : undefined
  document.body.innerHTML = await p.render({})
  const loads: string[] = []
  await attachAll(document, async (src) => { loads.push(src); return src.includes('?fill=') ? fill : c })
  return loads
}

test('#1263: the server renders the fill in each row; the island names its module in f', async () => {
  await mount()
  const el = document.querySelector('cl-island')!
  expect(JSON.parse(el.getAttribute('f')!)).toEqual({ option: '/page.tscl?fill=0' })
  expect(document.querySelector('li')!.innerHTML).toBe('<!--[0--><!--[s--><b>Ada</b><!--]s--><!--]-->')
})

test('#1263: a row the browser adds renders the fill from its module, escaped, before attach finishes', async () => {
  const loads = await mount()
  expect(loads).toEqual(['/pick-list.tscl', '/page.tscl?fill=0'])
  document.querySelector('button')!.click(); await tick()
  const rows = [...document.querySelectorAll('li')]
  expect(rows.map((r) => r.innerHTML)).toEqual(['<!--[0--><!--[s--><b>Ada</b><!--]s--><!--]-->', '<!--[0--><!--[s--><b>Grace &lt;3</b><!--]s--><!--]-->'])
})

test('#1263: unfilled, or a fill with no module, the rows render the slot\'s fallback', async () => {
  await mount(page.replace(/\n    @slot[^\n]*/, ''))
  expect(document.querySelector('cl-island')!.hasAttribute('f')).toBe(false)
  document.querySelector('button')!.click(); await tick()
  expect([...document.querySelectorAll('li')].map((r) => r.innerHTML)).toEqual(['<!--[0--><!--[s-->•<!--]s--><!--]-->', '<!--[0--><!--[s-->•<!--]s--><!--]-->'])
})

// #1263: a client route renders the page in the browser (?render modules, compiled with renderImports), with no fill
// modules to name: the island names each fill held by this page instead, and rows it adds still render the fill.
test('#1263: rendered in the browser (a client route), rows an island adds render the fill, not the fallback', async () => {
  const render = (src: string, file: string) => compile(src, { file, target: 'server', clientUrl: `/${file}`, scope: file.slice(0, 2), renderImports: true }).code
  const p = await importCode(render(page, 'page.tscl'), `rs${n++}`, { './pick-list.tscl?render': render(island, 'pick-list.tscl') }, true)
  const c = await importCode(compile(island, { file: 'pick-list.tscl', target: 'client', scope: 'pi' }).code, `rs${n++}`)
  document.body.innerHTML = await p.render({})
  const loads: string[] = []
  await attachAll(document, async (src) => { loads.push(src); return c })
  expect(loads).toEqual(['/pick-list.tscl'])
  document.querySelector('button')!.click(); await tick()
  expect([...document.querySelectorAll('li')].map((r) => r.innerHTML)).toEqual(['<!--[0--><!--[s--><b>Ada</b><!--]s--><!--]-->', '<!--[0--><!--[s--><b>Grace &lt;3</b><!--]s--><!--]-->'])
  // Server HTML can't name a held fill the page doesn't hold: an unknown one fails the island's load, as a bad URL does
  document.body.innerHTML = `<cl-island c="pick-list" src="/pick-list.tscl" p="{}" f='{"option":"cl-fill:999"}'></cl-island>`
  await attachAll(document, async () => c).catch(() => {})
  expect(document.querySelector('cl-island')!.hasAttribute('data-cl-ready')).toBe(false)
})

// #1875 review: a held fill taken by an island whose load then fails (a fill module that didn't load) is still the
// island's when the loader retries it; another island can't take it
test('#1875 review: a held fill stays the island\'s across a retried load', async () => {
  const render = (src: string, file: string) => compile(src, { file, target: 'server', clientUrl: `/${file}`, scope: file.slice(0, 2), renderImports: true }).code
  const p = await importCode(render(page, 'page.tscl'), `rs${n++}`, { './pick-list.tscl?render': render(island, 'pick-list.tscl') }, true)
  const c = await importCode(compile(island, { file: 'pick-list.tscl', target: 'client', scope: 'pi' }).code, `rs${n++}`)
  document.body.innerHTML = await p.render({})
  const el = document.querySelector('cl-island')!
  // the first load takes the fill (ready), then fails, as when an island inside it fails to load
  const once = { ...c, ready: async (e: Element, l: never) => { await c.ready(e, l); throw new TypeError('offline') } }
  await attachAll(document, async () => once).catch(() => {})
  expect(el.hasAttribute('data-cl-ready')).toBe(false)
  await attachAll(document, async () => c)
  expect(el.hasAttribute('data-cl-ready')).toBe(true)
  document.querySelector('button')!.click(); await tick()
  expect([...document.querySelectorAll('li')].map((r) => r.innerHTML)).toEqual(['<!--[0--><!--[s--><b>Ada</b><!--]s--><!--]-->', '<!--[0--><!--[s--><b>Grace &lt;3</b><!--]s--><!--]-->'])
})

test('#1961: a row\'s fill follows its row: new data for a kept row renders the fill again', async () => {
  const renaming = island.replace("const add = () =>", "const rename = () => { items = items.map((i) => ({ ...i, name: i.name + '!' })) }\n  const add = () =>").replace('<button type="button" (click)="add()">Add</button>', '<button type="button" (click)="add()">Add</button><button class="rename" type="button" (click)="rename()">Rename</button>')
  const server = (src: string, file: string) => compile(src, { file, target: 'server', clientUrl: `/${file}`, scope: file.slice(0, 2), fillUrl: (i) => `/page.tscl?fill=${i}` }).code
  const p = await importCode(server(page, 'page.tscl'), `rs${n++}`, { './pick-list.tscl': server(renaming, 'pick-list.tscl') }, true)
  const c = await importCode(compile(renaming, { file: 'pick-list.tscl', target: 'client', scope: 'pi' }).code, `rs${n++}`)
  const fill = await importCode(compile(page, { file: 'page.tscl', target: 'server', renderImports: true, fill: 0 }).code, `rs${n++}`, {}, true)
  document.body.innerHTML = await p.render({})
  await attachAll(document, async (src) => (src.includes('?fill=') ? fill : c))
  const li = document.querySelector('li')!
  ;(document.querySelector('.rename') as HTMLElement).click()
  await tick()
  expect(document.querySelector('li')).toBe(li) // the same row, kept by its id
  expect(li.innerHTML).toBe('<!--[0--><!--[s--><b>Ada!</b><!--]s--><!--]-->')
})
