// @vitest-environment happy-dom
// #1315: a child imported with ?lazy isn't in its island's module: it's import()ed when the browser first renders a
// branch holding it. Until then the branch shown stays (or the @if's @placeholder shows), and the server's own branch
// attaches without it.
import { afterEach, expect, test } from 'vitest'
import { compile } from '../../src/compiler/index.ts'
import { attachAll } from '../../src/runtime/loader.ts'
import { importCode } from '../helpers.ts'

afterEach(() => { document.body.innerHTML = '' })

const hero = `<script lang="ts">
  const { v = 0 } = defProps<{ v?: number }>()
</script>
<p class="hero">hero {{ v }}</p>`
const page = (placeholder = '') => `<script lang="ts">
  import HeroSection from './hero-section.tscl?lazy'
  let kind = state('quote')
  let n = state(1)
</script>
<div>@if (kind === 'hero') { <hero-section [v]="n" /> } @else { <p class="quote">quote</p> }${placeholder}
<button type="button" class="hero-on" (click)="kind = 'hero'">hero</button><button type="button" class="more" (click)="n++">more</button></div>`

const server = (src: string, file: string) => compile(src, { file, target: 'server', clientUrl: `/${file}` }).code
let n = 0
async function mount(src: string) {
  const id = `lz${n++}`
  const deps = { './hero-section.tscl': server(hero, 'hero-section.tscl'), './hero-section.tscl?render': server(hero, 'hero-section.tscl') }
  const client = compile(src, { file: 'page.tscl', target: 'client' }).code
  expect(client).not.toMatch(/^import .*hero-section/m) // not in the island's module
  const s = await importCode(compile(src, { file: 'page.tscl', target: 'server', clientUrl: '/page.tscl' }).code, id + '-s', deps)
  const c = await importCode(client, id + '-c', deps)
  document.body.innerHTML = s.render({})
  await attachAll(document, async () => c)
}
const click = (sel: string) => (document.querySelector(sel) as HTMLElement).click()
const until = async (ok: () => boolean) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 5)) }

test('#1315: the old branch stays until the lazy child is in, then the new one renders and stays live', async () => {
  await mount(page())
  click('.hero-on')
  expect(document.querySelector('.quote')).not.toBeNull() // kept while hero-section loads
  await until(() => !!document.querySelector('.hero'))
  expect(document.querySelector('.hero')!.textContent).toBe('hero 1')
  expect(document.querySelector('.quote')).toBeNull()
  click('.more')
  await until(() => document.querySelector('.hero')!.textContent === 'hero 2')
  expect(document.querySelector('.hero')!.textContent).toBe('hero 2')
})

test('#1315: @placeholder shows while the lazy child loads', async () => {
  await mount(page(' @placeholder { <p class="wait">loading</p> }'))
  click('.hero-on')
  expect(document.querySelector('.wait')).not.toBeNull()
  expect(document.querySelector('.quote')).toBeNull()
  await until(() => !!document.querySelector('.hero'))
  expect(document.querySelector('.wait')).toBeNull()
})

test('#1315: the server\'s branch with a lazy child attaches as rendered, and re-renders once the child is in', async () => {
  await mount(page().replace("state('quote')", "state('hero')"))
  expect(document.querySelector('.hero')!.textContent).toBe('hero 1') // the server's HTML
  click('.more')
  await until(() => document.querySelector('.hero')!.textContent === 'hero 2')
  expect(document.querySelector('.hero')!.textContent).toBe('hero 2')
})

test('#1315: the server renders a lazy child as any other; a bad ?lazy query is a located error', () => {
  expect(server(page().replace("state('quote')", "state('hero')"), 'page.tscl')).toContain("from './hero-section.tscl'")
  expect(() => compile(page().replace('?lazy', '?lazy&prefetch=soon'), { file: 'page.tscl', target: 'client' })).toThrow(/page\.tscl:2:\d+ a component import takes \?lazy or \?lazy&prefetch=idle, not \?lazy&prefetch=soon/)
})

test('#1315: in an island a lazy child can\'t go in a @for row or an @await branch; @placeholder needs a lazy child', () => {
  const island = (body: string) => `<script lang="ts">
  import HeroSection from './hero-section.tscl?lazy'
  let xs = state([1])
</script>
<div>${body}<button type="button" (click)="xs = []">x</button></div>`
  expect(() => compile(island('@for (x of xs; track x) { <hero-section /> }'), { file: 'p.tscl', target: 'client' })).toThrow(/p\.tscl:5:\d+ HeroSection is imported with \?lazy, which in an island goes in an @if branch or outside blocks: an @for row/)
  expect(() => compile(island('@await (Promise.resolve(1)) { } @then (v) { <hero-section /> }'), { file: 'p.tscl', target: 'client' })).toThrow(/an @await branch/)
  expect(() => compile(island('@if (xs.length) { <p>a</p> } @placeholder { <p>…</p> }'), { file: 'p.tscl', target: 'client' })).toThrow(/@placeholder shows in an island while a branch's lazy children load: this @if has none/)
  expect(() => compile('<div><p>a</p> @placeholder { b }</div>', { file: 'p.tscl', target: 'server' })).not.toThrow() // text after an element, not after a block
  expect(() => compile('<div>@for (x of [1]; track x) { <p>a</p> } @placeholder { b }</div>', { file: 'p.tscl', target: 'server' })).toThrow(/@placeholder follows an @if/)
})
