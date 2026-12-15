// #1526: useId() on the server: a counter owned by the request, after its page's prefix (cl-wvjl67o803-0, cl-wvjl67o803-1… on
// '/'), never shared between requests.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { useId } from '../../src/runtime/index.ts'
import { createHandler } from '../../src/server/handler.ts'
import { importCode } from '../helpers.ts'

const page = (render: () => string | Promise<string>) => createHandler({ '/src/pages/index.tscl': async () => ({ render }) })
const P = 'cl-wvjl67o803-' // '/'s prefix: fixed, so a page renders the same ids on every build
const body = async (res: Response) => /<p>(.*)<\/p>/.exec(await res.text())![1]

test('each request counts from its page\'s prefix and 0, so the same page renders the same ids', async () => {
  const h = page(() => `<p>${useId()} ${useId()}</p>`)
  expect(await body(await h.fetch(new Request('http://x/')))).toBe(`${P}0 ${P}1`)
  expect(await body(await h.fetch(new Request('http://x/')))).toBe(`${P}0 ${P}1`)
})

test('concurrent requests never share a counter', async () => {
  const tick = () => new Promise((r) => setTimeout(r, 5))
  const h = page(async () => { const a = useId(); await tick(); const b = useId(); await tick(); return `<p>${a} ${b} ${useId()}</p>` })
  const out = await Promise.all([1, 2, 3].map(() => h.fetch(new Request('http://x/')).then(body)))
  expect(out).toEqual([1, 2, 3].map(() => `${P}0 ${P}1 ${P}2`))
})

test('with no request in flight (a direct render) ids come from the browser counter, cl-b', () => {
  const a = useId()
  expect(a).toMatch(/^cl-b\d+$/)
  expect(useId()).not.toBe(a)
})

test('a component whose script only makes ids is stateless: it renders them on the server and ships nothing', async () => {
  const src = `<script lang="ts">
  import { useId } from 'clarusjs/runtime'
  const id = useId(), hint = useId()
</script>
<p><input [id]="id" [aria-describedby]="hint" /><small [id]="hint">x</small></p>`
  expect(compile(src, { file: 'x.tscl', target: 'client' }).code).toBe('export {}\n')
  const s = await importCode(compile(src, { file: 'x.tscl', target: 'server' }).code, 'useid-stateless')
  const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => s.render({}) }) })
  expect(await (await h.fetch(new Request('http://x/'))).text()).toContain(`<input id="${P}0" aria-describedby="${P}1"`)
})

test("an island's state carries its id (s=), so attach reuses it", async () => {
  const src = `<script lang="ts">
  import { useId } from 'clarusjs/runtime'
  const id = useId()
</script>
<button [aria-controls]="id" (click)="console.log(id)">x</button>`
  const s = await importCode(compile(src, { file: 'x.tscl', target: 'server', clientUrl: '/x.js' }).code, 'useid-island')
  const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => s.render({}) }) })
  const html = await (await h.fetch(new Request('http://x/'))).text()
  expect(html).toContain(`aria-controls="${P}0"`)
  expect(html).toContain(`s="{&quot;id&quot;:&quot;${P}0&quot;}"`)
})

test('#1557 review: pages never share ids, so a fragment swap keeps every id in the document unique', async () => {
  // Page A's persisted player keeps A's ids across a swap to B; B's fragment must not reuse them.
  const player = () => `<div data-cl-persist="player"><input id="${useId()}"></div>`
  const h = createHandler({
    '/src/pages/a.tscl': async () => ({ render: () => `<main data-cl-swap>${player()}</main>` }),
    '/src/pages/b.tscl': async () => ({ render: () => `<main data-cl-swap><input id="${useId()}">${player()}</main>` }),
  }, { fragments: true })
  const ids = async (url: string) => [...(await (await h.fetch(new Request(url))).text()).matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
  const a = await ids('http://x/a')
  const b = await ids('http://x/b/index.frag.html')
  expect(a).toHaveLength(1)
  expect(b).toHaveLength(2)
  expect(b.filter((id) => a.includes(id))).toEqual([])
  // Still reproducible: the page and its fragment make the same ids.
  expect(await ids('http://x/b/')).toEqual(b)
  expect(await ids('http://x/a/index.frag.html')).toEqual(a)
})

test('#1557 review: two pages whose paths a 32-bit hash mixes up still get different ids', async () => {
  // FNV-1a 32 gives both of these 'cl-1uie363-': a fragment swap between them could keep a duplicate id.
  const h = createHandler({ '/src/pages/[slug].tscl': async () => ({ render: () => `<p>${useId()}</p>` }) })
  const a = await body(await h.fetch(new Request('http://x/page-997636dff432')))
  const b = await body(await h.fetch(new Request('http://x/page-990697a90eea')))
  expect(a).not.toBe(b)
})

test('#1557 review: "__data.json" as a server route\'s param is part of its page, not a data request', async () => {
  const h = createHandler({ '/src/pages/[...rest].tscl': async () => ({ render: () => `<p>${useId()}</p>` }) }, { fragments: true, modes: { '/*': 'server' } })
  const id = async (path: string) => body(await h.fetch(new Request(`http://x${path}`)))
  const page = await id('/a/__data.json')
  expect(page).not.toBe(await id('/a'))
  expect(await id('/a/__data.json/index.frag.html')).toBe(page)
})
