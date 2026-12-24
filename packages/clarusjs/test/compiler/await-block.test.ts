// @vitest-environment happy-dom
// #430 part 2: @await (promise) { pending } @then (value) { … } @catch (error) { … }. Outside islands the server
// awaits it (the data is in the HTML); in an island the server renders the pending branch and the browser swaps in
// @then or @catch when the promise settles, the newest promise winning.
import { resolve } from 'node:path'
import { build } from 'vite'
import { afterEach, expect, test, vi } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { ClarusError } from '../../src/compiler/errors.ts'
import { parse } from '../../src/compiler/parse.ts'
import { importCode, unscoped } from '../helpers.ts'

const server = (source: string) => compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/x', scope: 's' }).code
const flush = () => new Promise((r) => setTimeout(r, 0))
function compileError(source: string): string {
  try { compile(source, { file: 'x.tscl', target: 'server', clientUrl: '/x' }); return '' } catch (e) { return (e as ClarusError).message }
}
afterEach(() => { delete (globalThis as { __get?: unknown }).__get })

test('parses @await with its pending block, @then (name) and @catch (name)', () => {
  const f = parse('@await (load()) { <i>…</i> } @then (rows) { {{ rows.length }} } @catch (e) { <b>{{ e }}</b> }', 'x.tscl')
  expect(f.nodes[0]).toMatchObject({
    type: 'await', expr: 'load()',
    pending: [{ type: 'text' }, { type: 'element', tag: 'i' }, { type: 'text' }],
    then: { name: 'rows', children: [{ type: 'text' }, { type: 'expr', expr: 'rows.length' }, { type: 'text' }] },
    catch: { name: 'e', children: [{ type: 'text' }, { type: 'element', tag: 'b' }, { type: 'text' }] },
  })
  expect(parse('@await (p) { wait }', 'x.tscl').nodes[0]).toMatchObject({ type: 'await', then: null, catch: null })
})

test('errors at their place: @then or @catch on their own, a name that isn\'t one, two @then', () => {
  expect(compileError('<p></p>\n@then (x) { }\n')).toMatch(/x\.tscl:2:1 @then without @await/)
  expect(compileError('@await (p) { } @then (a.b) { }\n')).toMatch(/x\.tscl:1:23 @then takes a name/)
  expect(compileError('@await (p) { } @catch (e) { } @then (v) { }\n')).toMatch(/@then comes before @catch/)
})

test('outside islands the server awaits it: @then with the value, @catch with the error (escaped as usual)', async () => {
  const src = "@input fail: boolean = false\n<div>@await (fail ? Promise.reject(new Error('<down>')) : Promise.resolve(['a', 'b'])) { <p>Loading</p> } @then (rows) { <ul>@for (r of rows; track r) {<li>{{ r }}</li>}</ul> } @catch (e) { <p>{{ e.message }}</p> }</div>\n"
  const { render } = await importCode(server(src), 'aw-s')
  const ok = render({})
  expect(ok).toBeInstanceOf(Promise)
  expect(unscoped(await ok)).toBe('<div> <ul><li>a</li><li>b</li></ul> </div>')
  expect(unscoped(await render({ fail: true }))).toBe('<div> <p>&lt;down&gt;</p> </div>')
})

test('outside islands, without @catch, a rejection fails the render (like a failing load())', async () => {
  const { render } = await importCode(server("<div>\n@await (Promise.reject(new Error('gone'))) { } @then (v) { {{ v }} }\n</div>\n"), 'aw-r')
  await expect(render({})).rejects.toThrow('gone')
})

const island = `<script>
  let id = state(1)
  globalThis.__bump = () => { id++ }
</script>
<section>
@await (globalThis.__get(id)) { <p class="pending">Loading {{ id }}</p> } @then (v) { <p class="v">{{ v }} for {{ id }}</p><button (click)="id++">next</button> } @catch (e) { <p class="err">{{ e.message }}</p> }
</section>
`

test('in an island the server renders the pending branch inside block markers; nothing is awaited there', async () => {
  ;(globalThis as { __get?: unknown }).__get = () => new Promise(() => {})
  const html = (await importCode(server(island), 'aw-is')).render({}) as string
  expect(html).toContain('<!--[b0:0-->')
  expect(html.replace(/<!--.*?-->/g, '')).toContain('Loading 1') // hole markers aside
})

test('in an island the browser swaps in @then when it settles; events inside it work; a newer promise wins; @catch', async () => {
  const waiting = new Map<number, { resolve(v: unknown): void; reject(e: unknown): void }>()
  ;(globalThis as { __get?: unknown }).__get = (n: number) => new Promise((resolve, reject) => waiting.set(n, { resolve, reject }))
  const s = await importCode(server(island), 'aw-ms')
  const c = await importCode(compile(island, { file: 'x.tscl', target: 'client' }).code, 'aw-mc')
  document.body.innerHTML = s.render({})
  const root = document.querySelector('cl-island')!
  c.attach(root, {})
  expect(root.querySelector('.pending')!.textContent).toBe('Loading 1')
  waiting.get(1)!.resolve('one')
  await flush()
  expect(root.querySelector('.v')!.textContent).toBe('one for 1')
  ;(root.querySelector('button') as HTMLElement).click() // id = 2: a new promise, back to pending
  expect(root.querySelector('.pending')!.textContent).toBe('Loading 2')
  waiting.get(2)!.resolve('two')
  await flush()
  expect(root.querySelector('.v')!.textContent).toBe('two for 2')
  // 3 is asked, then 4 before 3 settles: 4's answer shows, and 3's (later) is ignored.
  const bump = (globalThis as { __bump?: () => void }).__bump!
  bump()
  bump()
  waiting.get(4)!.resolve('four')
  await flush()
  waiting.get(3)!.resolve('three')
  await flush()
  expect(root.querySelector('.v')!.textContent).toBe('four for 4')
  bump()
  waiting.get(5)!.reject(new Error('down'))
  await flush()
  expect(root.querySelector('.err')!.textContent).toBe('down')
})

test('in an island, without @catch, a rejection is logged in development, naming the component (#867)', async () => {
  const src = `<script>\n  let id = state(1)\n</script>\n<section>\n@await (globalThis.__get(id)) { <p class="pending">Loading</p> } @then (v) { <p>{{ v }}</p> }\n</section>\n`
  ;(globalThis as { __get?: unknown }).__get = () => Promise.reject(new Error('down'))
  const s = await importCode(compile(src, { file: 'posts.tscl', target: 'server', clientUrl: '/x', scope: 's' }).code, 'aw-nc-s')
  const c = await importCode(compile(src, { file: 'posts.tscl', target: 'client' }).code, 'aw-nc-c')
  document.body.innerHTML = s.render({})
  const errors: unknown[][] = []
  const original = console.error
  console.error = (...a: unknown[]) => { errors.push(a) }
  try {
    c.attach(document.querySelector('cl-island')!, {})
    await flush()
  } finally { console.error = original }
  expect(errors).toHaveLength(1)
  expect(errors[0][0]).toBe('[clarusjs] posts: @await rejected and has no @catch')
  expect((errors[0][1] as Error).message).toBe('down')
})

test('with @catch, a rejection in an island logs nothing', async () => {
  ;(globalThis as { __get?: unknown }).__get = () => Promise.reject(new Error('down'))
  const s = await importCode(server(island), 'aw-c-s')
  const c = await importCode(compile(island, { file: 'x.tscl', target: 'client' }).code, 'aw-c-c')
  document.body.innerHTML = s.render({})
  const errors: unknown[] = []
  const original = console.error
  console.error = (...a: unknown[]) => { errors.push(a) }
  try {
    c.attach(document.querySelector('cl-island')!, {})
    await flush()
  } finally { console.error = original }
  expect(errors).toEqual([])
  expect(document.querySelector('.err')!.textContent).toBe('down')
})

test('#1732 review: without @catch, a superseded promise that rejects later logs nothing', async () => {
  const src = `<script>\n  let id = state(1)\n</script>\n<section>\n<button (click)="id = 2">next</button>\n@await (globalThis.__get(id)) { <p class="pending">Loading</p> } @then (v) { <p class="v">{{ v }}</p> }\n</section>\n`
  const waiting = new Map<number, { resolve(v: unknown): void; reject(e: unknown): void }>()
  ;(globalThis as { __get?: unknown }).__get = (n: number) => new Promise((resolve, reject) => { waiting.set(n, { resolve, reject }) })
  const s = await importCode(compile(src, { file: 'posts.tscl', target: 'server', clientUrl: '/x', scope: 's' }).code, 'aw-sup-s')
  const c = await importCode(compile(src, { file: 'posts.tscl', target: 'client' }).code, 'aw-sup-c')
  document.body.innerHTML = s.render({})
  const errors: unknown[][] = []
  const original = console.error
  console.error = (...a: unknown[]) => { errors.push(a) }
  try {
    c.attach(document.querySelector('cl-island')!, {})
    await flush()
    document.querySelector('button')!.click()
    await flush()
    waiting.get(2)!.resolve('two')
    await flush()
    waiting.get(1)!.reject(new Error('old'))
    await flush()
  } finally { console.error = original }
  expect(document.querySelector('.v')!.textContent).toBe('two')
  expect(errors).toHaveLength(0)
})

test('#867·4: in production, an @await rejection without @catch is reported (reportError), not logged; a superseded one is not', async () => {
  // As a production build has it: import.meta.env.DEV replaced with false (vitest can't stub it for the runtime).
  const env = process.env.NODE_ENV
  process.env.NODE_ENV = 'production' // vitest sets NODE_ENV=test, which Vite would treat as development
  let out
  try {
    out = await build({ configFile: false, logLevel: 'silent', mode: 'production', build: { write: false, minify: false, lib: { entry: resolve(import.meta.dirname, '../../src/runtime/index.ts'), formats: ['es'] } } })
  } finally {
    process.env.NODE_ENV = env
  }
  const code = (out as { output: { type: string; code?: string }[] }[])[0]!.output.find((o) => o.type === 'chunk')!.code!
  const rt = await importCode(code, 'aw-prod-rt')
  const reported: unknown[] = []
  const errors: unknown[] = []
  let onReport: (() => void) | undefined
  vi.stubGlobal('reportError', (e: unknown) => { reported.push(e); onReport?.() })
  const error = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => { errors.push(a) })
  try {
    const waiting = new Map<number, (e: unknown) => void>()
    const id = rt.state(1)
    rt.awaited(() => { const n = id.get(); return new Promise((_, reject) => { waiting.set(n, reject) }) }, {})
    id.set(2)
    await flush()
    waiting.get(1)!(new Error('old')) // superseded: nothing says so
    await flush()
    expect(reported).toEqual([])
    waiting.get(2)!(new Error('down'))
    await flush()
    // with @catch the compiler passes no ctx: nothing is reported
    rt.awaited(() => Promise.reject(new Error('caught')))
    await flush()
    // A window 'error' listener retrying as it's reported (#1741 review): the retry stays pending, the old error not shown.
    const input = rt.state(0)
    onReport = () => input.set(1)
    const retry = rt.awaited(() => (input.get() === 0 ? Promise.reject(new Error('first')) : new Promise(() => {})), {})
    await flush()
    expect(input.get()).toBe(1)
    expect(retry.k()).toBe(0)
  } finally { error.mockRestore(); vi.unstubAllGlobals() }
  expect(reported.map((e) => (e as Error).message)).toEqual(['down', 'first'])
  expect(errors).toEqual([])
})
