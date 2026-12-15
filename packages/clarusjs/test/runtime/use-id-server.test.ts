// #1526: useId() on the server: a counter owned by the request (cl-0, cl-1…), never shared between requests.
import { expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { useId } from '../../src/runtime/index.ts'
import { createHandler } from '../../src/server/handler.ts'
import { importCode } from '../helpers.ts'

const page = (render: () => string | Promise<string>) => createHandler({ '/src/pages/index.tscl': async () => ({ render }) })
const body = async (res: Response) => /<p>(.*)<\/p>/.exec(await res.text())![1]

test('each request counts from cl-0, so the same page renders the same ids', async () => {
  const h = page(() => `<p>${useId()} ${useId()}</p>`)
  expect(await body(await h.fetch(new Request('http://x/')))).toBe('cl-0 cl-1')
  expect(await body(await h.fetch(new Request('http://x/')))).toBe('cl-0 cl-1')
})

test('concurrent requests never share a counter', async () => {
  const tick = () => new Promise((r) => setTimeout(r, 5))
  const h = page(async () => { const a = useId(); await tick(); const b = useId(); await tick(); return `<p>${a} ${b} ${useId()}</p>` })
  const out = await Promise.all([1, 2, 3].map(() => h.fetch(new Request('http://x/')).then(body)))
  expect(out).toEqual(['cl-0 cl-1 cl-2', 'cl-0 cl-1 cl-2', 'cl-0 cl-1 cl-2'])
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
  expect(await (await h.fetch(new Request('http://x/'))).text()).toContain('<input id="cl-0" aria-describedby="cl-1"')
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
  expect(html).toContain('aria-controls="cl-0"')
  expect(html).toMatch(/ s="[^"]*cl-0/)
})
