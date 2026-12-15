// #1570: a fragment swap keeps elements with the ids they were rendered with (data-cl-persist elements, and the
// layout's content outside the data-cl-swap region). Going A → B → A, where A's render changed in between (a field
// now renders first), must not give a kept element's id to a new one: every id stays unique and every label and
// ARIA reference resolves to its own element. Compiled components, rendered by createHandler as the server does
// (Node environment: useId() reads the request's counter only where SSR is on); the swap is the runtime's own.
import { Window } from 'happy-dom'
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { createHandler } from '../../src/server/handler.ts'
import { importCode } from '../helpers.ts'

const win = new Window({ url: 'http://x/a' }) as unknown as Record<string, unknown>
for (const key of Object.getOwnPropertyNames(win)) if (!(key in globalThis)) (globalThis as Record<string, unknown>)[key] = win[key]
const { swap } = await import('../../src/runtime/fragments.ts')

afterEach(() => { document.head.innerHTML = ''; document.body.innerHTML = '' })

// A labelled input with a hint: three references (for, aria-describedby) to two ids.
const field = `<script lang="ts">
  import { useId } from 'clarusjs/runtime'
  const props = defProps<{ name: string }>()
  const id = useId(), hint = useId()
</script>
<p><label [for]="id">{{ props.name }}</label><input [id]="id" [name]="props.name" [aria-describedby]="hint" /><small [id]="hint">{{ props.name }} hint</small></p>
`
const server = (src: string, file: string) => compile(src, { file, target: 'server', clientUrl: `/${file}.js` }).code
let n = 0
async function app(sources: Record<string, string>) {
  const deps: Record<string, string> = { './field.tscl': server(field, 'field.tscl') }
  for (const [name, src] of Object.entries(sources)) if (!name.startsWith('page')) deps[`./${name}.tscl`] = server(src, `${name}.tscl`)
  let extra = false
  const pages: Record<string, () => Promise<{ render: () => string }>> = {}
  for (const [name, src] of Object.entries(sources)) {
    if (!name.startsWith('page')) continue
    const s = await importCode(server(src, `${name}.tscl`), `kept-${n++}`, deps, true)
    pages[`/src/pages/${name.slice(4)}.tscl`] = async () => ({ render: () => s.render({ extra }) })
  }
  return { h: createHandler(pages, { fragments: true }), setExtra: (v: boolean) => { extra = v } }
}

async function load(h: { fetch(r: Request): Promise<Response> }, url: string) {
  const doc = new DOMParser().parseFromString(await (await h.fetch(new Request(url))).text(), 'text/html')
  document.head.innerHTML = doc.head.innerHTML
  document.body.innerHTML = doc.body.innerHTML
}
const go = (h: { fetch(r: Request): Promise<Response> }, url: string) => swap(new URL(url), (src) => h.fetch(new Request(`http://x${src}`)), () => true)

function expectOwnIds(names: string[]) {
  const ids = [...document.querySelectorAll('[id]')].map((e) => e.id).filter((id) => id != 'cl-live')
  expect(ids).toHaveLength(names.length * 2)
  expect(new Set(ids).size).toBe(ids.length)
  for (const name of names) {
    const el = document.querySelector<HTMLInputElement>(`input[name=${name}]`)!
    const label = [...document.querySelectorAll('label')].find((l) => l.textContent == name)!
    expect(document.getElementById(label.htmlFor), name).toBe(el)
    expect(document.getElementById(el.getAttribute('aria-describedby')!)!.textContent).toBe(`${name} hint`)
  }
}

const header = `@import field from './field.tscl'\n<script lang="ts">\n  const props = defProps<{ extra?: boolean }>()\n</script>\n`

test('#1570: a persisted element keeps its ids, and page A rendered again in another order never reuses them', async () => {
  const { h, setExtra } = await app({
    // A's extra field renders before the persisted player once it's shown
    pagea: `${header}<main>@if (props.extra) {<field name="extra" />}<div data-cl-persist="player"><field name="volume" /></div><field name="search" /></main>\n`,
    pageb: `${header}<main><field name="email" /><div data-cl-persist="player"><field name="volume" /></div></main>\n`,
  })
  await load(h, 'http://x/a')
  const volume = document.querySelector('input[name=volume]')
  await go(h, 'http://x/b')
  expectOwnIds(['email', 'volume'])
  setExtra(true)
  await go(h, 'http://x/a')
  expect(document.querySelector('input[name=volume]')).toBe(volume) // the very same element, kept throughout
  expectOwnIds(['extra', 'volume', 'search'])
})

test('#1570: the layout outside the swap region keeps its ids, and page A rendered again never reuses them', async () => {
  const { h, setExtra } = await app({
    layout: `@import field from './field.tscl'\n<div><main data-cl-swap><slot /></main><footer><field name="footer" /></footer></div>\n`,
    pagea: `${header}@import layout from './layout.tscl'\n<layout>@if (props.extra) {<field name="extra" />}<field name="search" /></layout>\n`,
    pageb: `${header}@import layout from './layout.tscl'\n<layout><field name="email" /></layout>\n`,
  })
  await load(h, 'http://x/a')
  const footer = document.querySelector('input[name=footer]')
  await go(h, 'http://x/b')
  expectOwnIds(['email', 'footer'])
  setExtra(true)
  await go(h, 'http://x/a')
  expect(document.querySelector('input[name=footer]')).toBe(footer)
  expectOwnIds(['extra', 'search', 'footer'])
})

test('#1570: a page and its fragment make the same ids, an island in a persisted element carries its id, and a key used twice gets two spaces', async () => {
  const disclosure = `<script lang="ts">
  import { useId } from 'clarusjs/runtime'
  const id = useId()
  let open = state(false)
</script>
<button [aria-controls]="id" (click)="open = !open">x</button>
`
  const deps = { './field.tscl': server(field, 'field.tscl'), './disclosure.tscl': server(disclosure, 'disclosure.tscl') }
  const page = `@import field from './field.tscl'\n@import disclosure from './disclosure.tscl'\n<main><field name="a" /><div data-cl-persist="k"><field name="b" /></div><div data-cl-persist="k"><field name="c" /></div><disclosure data-cl-persist="d" /></main>\n`
  const s = await importCode(server(page, 'page.tscl'), `kept-${n++}`, deps, true)
  const h = createHandler({ '/src/pages/a.tscl': async () => ({ render: () => s.render({}) }) }, { fragments: true })
  const ids = async (url: string) => [...(await (await h.fetch(new Request(url))).text()).matchAll(/ (?:id|aria-controls)="([^"]+)"/g)].map((m) => m[1]!)
  const all = await ids('http://x/a')
  expect(await ids('http://x/a/index.frag.html')).toEqual(all)
  expect(await ids('http://x/a')).toEqual(all) // reproducible
  expect(new Set(all.slice(0, 6)).size).toBe(6) // a, then the two k elements: three spaces
  const prefixes = new Set(all.map((id) => id.replace(/\d+$/, '')))
  expect(prefixes.size).toBe(4) // the page's, k's first, k's second, d's
  const html = await (await h.fetch(new Request('http://x/a'))).text()
  expect(html).toContain(`s="{&quot;open&quot;:false,&quot;id&quot;:&quot;${all[6]}&quot;}"`) // attach reuses it
})
